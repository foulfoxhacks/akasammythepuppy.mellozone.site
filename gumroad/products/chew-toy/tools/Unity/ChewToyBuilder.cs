// Build-time tool (NOT shipped in the .unitypackage). Generates every Unity asset of the
// VRChat Chew Toy from the source FBX / PNG / WAV, then exports the .unitypackage.
// Run: Unity -batchmode -quit -projectPath <proj> -executeMethod ChewToyBuilder.BuildAll
// VRCFury and Modular Avatar are reached by reflection, so this compiles with either missing.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Reflection;
using UnityEditor;
using UnityEditor.Animations;
using UnityEngine;
using VRC.SDK3.Avatars.ScriptableObjects;
using Ctl = VRC.SDK3.Avatars.ScriptableObjects.VRCExpressionsMenu.Control;

public static class ChewToyBuilder
{
    const string R = "Assets/VRChat-ChewToy";
    const string P_TOY = "ChewToy/Toy", P_CHEW = "ChewToy/Chew", P_SQUEAK = "ChewToy/Squeak", P_VOL = "ChewToy/Volume";
    // grab: synced "which hand holds it", local-only enable toggle, contact inputs (animator-only)
    const string P_HELD_L = "ChewToy/HeldL", P_HELD_R = "ChewToy/HeldR", P_GRAB_ON = "ChewToy/GrabEnabled";
    const string P_TOUCH_L = "ChewToy/TouchL", P_TOUCH_R = "ChewToy/TouchR";
    const int GESTURE_FIST = 1;
    static readonly string[] ANCHORS = { "HandAnchor_L_Wrist", "HandAnchor_L_Knuckle", "HandAnchor_R_Wrist", "HandAnchor_R_Knuckle" };
    static readonly HumanBodyBones[][] ANCHOR_BONES =
    {
        new[] { HumanBodyBones.LeftHand }, new[] { HumanBodyBones.LeftMiddleProximal, HumanBodyBones.LeftHand },
        new[] { HumanBodyBones.RightHand }, new[] { HumanBodyBones.RightMiddleProximal, HumanBodyBones.RightHand },
    };
    const float DEFAULT_VOLUME = 0.7f, SQUEAK_LEN = 0.36f;
    static readonly List<string> Log = new List<string>();

    [MenuItem("Tools/Chew Toy Build/Build All")]
    public static void BuildAll()
    {
        try
        {
            foreach (var d in new[] { "Materials", "Animations", "Animations/Manual", "Animator", "Menus", "Prefabs" })
                Directory.CreateDirectory(Path.Combine(R, d));
            AssetDatabase.Refresh();
            ConfigureImporters();
            var mats = BuildMaterials();
            BuildAnimator("", "ChewToy_FX", "Animations");
            BuildAnimator("ChewToy_Manual/", "ChewToy_FX_Manual", "Animations/Manual");
            var menu = BuildMenus(out var rootMenu);
            var prms = BuildParameters();
            BuildPrefabs(mats, rootMenu, prms);
            AssetDatabase.SaveAssets();
            Verify();
            var pkg = Path.GetFullPath(Path.Combine(R, "VRChat-ChewToy.unitypackage"));
            var assets = AssetDatabase.FindAssets("", new[] { R })
                .Select(AssetDatabase.GUIDToAssetPath)
                .Where(p => !p.EndsWith(".unitypackage") && !p.Contains("/Models/Source/"))
                .Distinct().ToArray();
            AssetDatabase.ExportPackage(assets, pkg, ExportPackageOptions.Default);
            Log.Add("Exported " + assets.Length + " assets -> " + pkg);
            foreach (var l in Log) Debug.Log("[ChewToy] " + l);
            Debug.Log("[ChewToy] BUILD OK");
        }
        catch (Exception e)
        {
            foreach (var l in Log) Debug.Log("[ChewToy] " + l);
            Debug.LogError("[ChewToy] BUILD FAILED: " + e);
            if (Application.isBatchMode) EditorApplication.Exit(1);
        }
    }

    // ---------------------------------------------------------------- importers
    static void ConfigureImporters()
    {
        var mi = (ModelImporter)AssetImporter.GetAtPath(R + "/Models/ChewToy.fbx");
        mi.materialImportMode = ModelImporterMaterialImportMode.None;
        mi.importAnimation = false;
        mi.animationType = ModelImporterAnimationType.None;
        mi.importCameras = mi.importLights = false;
        mi.isReadable = false;
        mi.meshCompression = ModelImporterMeshCompression.Off;
        mi.importBlendShapes = false;
        mi.SaveAndReimport();

        foreach (var path in AssetDatabase.FindAssets("t:Texture2D", new[] { R + "/Textures" }).Select(AssetDatabase.GUIDToAssetPath))
        {
            var ti = (TextureImporter)AssetImporter.GetAtPath(path);
            bool icon = path.Contains("/Icons/");
            ti.textureType = path.EndsWith("Normal.png") ? TextureImporterType.NormalMap : TextureImporterType.Default;
            ti.sRGBTexture = !path.EndsWith("MetallicSmoothness.png") && !path.EndsWith("Normal.png");
            ti.alphaIsTransparency = icon;
            ti.mipmapEnabled = !icon;
            ti.streamingMipmaps = !icon; // VRChat SDK warns about non-streaming mips
            ti.maxTextureSize = icon ? 256 : 1024;
            ti.textureCompression = TextureImporterCompression.Compressed;
            ti.SetPlatformTextureSettings(new TextureImporterPlatformSettings
            {
                name = "Android", overridden = true, maxTextureSize = icon ? 128 : 512,
                format = TextureImporterFormat.ASTC_6x6
            });
            ti.SaveAndReimport();
        }

        var ai = (AudioImporter)AssetImporter.GetAtPath(R + "/Audio/ChewToy_Squeak.wav");
        ai.forceToMono = true;
        ai.loadInBackground = false;
        var s = ai.defaultSampleSettings;
        s.loadType = AudioClipLoadType.DecompressOnLoad;
        s.compressionFormat = AudioCompressionFormat.Vorbis;
        s.quality = 0.6f;
        s.sampleRateSetting = AudioSampleRateSetting.PreserveSampleRate;
        ai.defaultSampleSettings = s;
        ai.SaveAndReimport();
    }

    // ---------------------------------------------------------------- materials
    static Dictionary<string, Material> BuildMaterials()
    {
        var bc = Load<Texture2D>("/Textures/BaseColor.png");
        var nm = Load<Texture2D>("/Textures/Normal.png");
        var ms = Load<Texture2D>("/Textures/MetallicSmoothness.png");
        var std = Shader.Find("Standard");
        var lite = Shader.Find("VRChat/Mobile/Standard Lite") ?? Shader.Find("VRChat/Mobile/Diffuse");
        var m = new Dictionary<string, Material>
        {
            ["Plush"] = Mat("ChewToy_Plush", std, Color.white, bc, nm, ms, 0.12f, 0.6f),
            ["Plush_Quest"] = Mat("ChewToy_Plush_Quest", lite, Color.white, bc, nm, ms, 0.12f, 0.6f),
            ["Plush_PinkTint"] = Mat("ChewToy_Plush_PinkTint", std, new Color(1f, 0.78f, 0.88f), bc, nm, ms, 0.12f, 0.6f),
            ["Rubber"] = Mat("ChewToy_Rubber", std, new Color(0.15f, 0.62f, 0.85f), null, null, null, 0.55f, 0f),
            ["Rubber_Quest"] = Mat("ChewToy_Rubber_Quest", lite, new Color(0.15f, 0.62f, 0.85f), null, null, null, 0.55f, 0f),
            ["Nub"] = Mat("ChewToy_NubBall", std, new Color(0.95f, 0.45f, 0.2f), null, null, null, 0.45f, 0f),
            ["Nub_Quest"] = Mat("ChewToy_NubBall_Quest", lite, new Color(0.95f, 0.45f, 0.2f), null, null, null, 0.45f, 0f),
        };
        Log.Add("Materials: " + string.Join(", ", m.Values.Select(x => x.name + "(" + x.shader.name + ")")));
        return m;
    }

    static Material Mat(string name, Shader sh, Color c, Texture2D bc, Texture2D nm, Texture2D ms, float smooth, float bump)
    {
        var path = R + "/Materials/" + name + ".mat";
        var mat = AssetDatabase.LoadAssetAtPath<Material>(path);
        if (mat == null) { mat = new Material(sh); AssetDatabase.CreateAsset(mat, path); }
        mat.shader = sh;
        mat.SetColor("_Color", c);
        if (bc) mat.SetTexture("_MainTex", bc);
        if (nm && mat.HasProperty("_BumpMap")) { mat.SetTexture("_BumpMap", nm); mat.SetFloat("_BumpScale", bump); mat.EnableKeyword("_NORMALMAP"); }
        if (ms && mat.HasProperty("_MetallicGlossMap")) { mat.SetTexture("_MetallicGlossMap", ms); mat.EnableKeyword("_METALLICGLOSSMAP"); }
        if (mat.HasProperty("_Glossiness")) mat.SetFloat("_Glossiness", smooth);
        if (mat.HasProperty("_GlossMapScale")) mat.SetFloat("_GlossMapScale", ms ? 1f : smooth);
        if (mat.HasProperty("_Metallic")) mat.SetFloat("_Metallic", 0f);
        mat.enableInstancing = true;
        EditorUtility.SetDirty(mat);
        return mat;
    }

    // ---------------------------------------------------------------- animations
    const string TOY = "Toy", CHEW = "Toy/ChewPivot", SQUISH = "Toy/ChewPivot/SquishPivot", SQUEAK = "Toy/Squeak";

    static AnimationClip Clip(string folder, string name, bool loop, Action<AnimationClip> fill)
    {
        var path = R + "/" + folder + "/" + name + ".anim";
        var clip = AssetDatabase.LoadAssetAtPath<AnimationClip>(path);
        if (clip == null) { clip = new AnimationClip(); AssetDatabase.CreateAsset(clip, path); }
        clip.ClearCurves();
        fill(clip);
        var st = AnimationUtility.GetAnimationClipSettings(clip);
        st.loopTime = loop;
        AnimationUtility.SetAnimationClipSettings(clip, st);
        EditorUtility.SetDirty(clip);
        return clip;
    }

    static void Curve(AnimationClip c, string path, Type t, string prop, params float[] tv)
    {
        var keys = new Keyframe[tv.Length / 2];
        for (int i = 0; i < keys.Length; i++) keys[i] = new Keyframe(tv[i * 2], tv[i * 2 + 1]);
        var curve = new AnimationCurve(keys);
        for (int i = 0; i < keys.Length; i++)
            AnimationUtility.SetKeyLeftTangentMode(curve, i, AnimationUtility.TangentMode.ClampedAuto);
        AnimationUtility.SetEditorCurve(c, EditorCurveBinding.FloatCurve(path, t, prop), curve);
    }

    static void Const(AnimationClip c, string path, Type t, string prop, float v) => Curve(c, path, t, prop, 0, v, 1f / 60f, v);

    static void Rest(AnimationClip c, string path, string kind)
    {
        foreach (var a in new[] { "x", "y", "z" })
        {
            if (kind.Contains("p")) Const(c, path, typeof(Transform), "m_LocalPosition." + a, 0);
            if (kind.Contains("r")) Const(c, path, typeof(Transform), "localEulerAnglesRaw." + a, 0);
            if (kind.Contains("s")) Const(c, path, typeof(Transform), "m_LocalScale." + a, 1);
        }
    }

    static Dictionary<string, AnimationClip> BuildClips(string pre, string folder)
    {
        var go = typeof(GameObject); var tr = typeof(Transform);
        var d = new Dictionary<string, AnimationClip>();
        d["Toy_Show"] = Clip(folder, "Toy_Show", false, c => Const(c, pre + TOY, go, "m_IsActive", 1));
        d["Toy_Hide"] = Clip(folder, "Toy_Hide", false, c => Const(c, pre + TOY, go, "m_IsActive", 0));
        d["Chewing_Idle"] = Clip(folder, "Chewing_Idle", true, c =>
        {   // 1.2 s loop: two bites, slight tug and roll, plush squash on each bite
            var p = pre + CHEW;
            Curve(c, p, tr, "localEulerAnglesRaw.x", 0, 0, .15f, 6, .3f, 0, .45f, -2, .6f, 0, .75f, 5, .9f, 0, 1.05f, -2, 1.2f, 0);
            Curve(c, p, tr, "localEulerAnglesRaw.y", 0, 0, .3f, 2, .6f, 0, .9f, -2, 1.2f, 0);
            Curve(c, p, tr, "localEulerAnglesRaw.z", 0, 0, .3f, -3, .6f, 0, .9f, 3, 1.2f, 0);
            Curve(c, p, tr, "m_LocalPosition.x", 0, 0, 1.2f, 0);
            Curve(c, p, tr, "m_LocalPosition.y", 0, 0, .15f, -.003f, .3f, 0, .75f, -.003f, .9f, 0, 1.2f, 0);
            Curve(c, p, tr, "m_LocalPosition.z", 0, 0, 1.2f, 0);
            Curve(c, p, tr, "m_LocalScale.x", 0, 1, .15f, 1.04f, .3f, 1, .75f, 1.04f, .9f, 1, 1.2f, 1);
            Curve(c, p, tr, "m_LocalScale.y", 0, 1, .15f, .93f, .3f, 1, .75f, .93f, .9f, 1, 1.2f, 1);
            Curve(c, p, tr, "m_LocalScale.z", 0, 1, .15f, 1.03f, .3f, 1, .75f, 1.03f, .9f, 1, 1.2f, 1);
        });
        d["Chewing_Disabled"] = Clip(folder, "Chewing_Disabled", false, c => Rest(c, pre + CHEW, "prs"));
        d["Squeak_Trigger"] = Clip(folder, "Squeak_Trigger", false, c =>
        {   // activating the Squeak object makes its AudioSource play once (Play On Awake)
            Curve(c, pre + SQUEAK, go, "m_IsActive", 0, 1, SQUEAK_LEN, 1);
            var s = pre + SQUISH;
            Curve(c, s, tr, "m_LocalScale.x", 0, 1, .06f, 1.14f, .2f, .97f, SQUEAK_LEN, 1);
            Curve(c, s, tr, "m_LocalScale.y", 0, 1, .06f, .78f, .2f, 1.04f, SQUEAK_LEN, 1);
            Curve(c, s, tr, "m_LocalScale.z", 0, 1, .06f, 1.1f, .2f, .98f, SQUEAK_LEN, 1);
        });
        d["Squeak_Reset"] = Clip(folder, "Squeak_Reset", false, c =>
        {
            Const(c, pre + SQUEAK, go, "m_IsActive", 0);
            Rest(c, pre + SQUISH, "s");
        });
        d["Volume_Min"] = Clip(folder, "Volume_Min", false, c => Const(c, pre + SQUEAK, typeof(AudioSource), "m_Volume", 0));
        d["Volume_Max"] = Clip(folder, "Volume_Max", false, c => Const(c, pre + SQUEAK, typeof(AudioSource), "m_Volume", 1));
        // Hold poses: weights of the Toy's VRC Parent Constraint sources
        // source0 = mouth (prefab root), 1/3 = left/right hand bone (grip offsets fitted per avatar).
        // 2/4 = knuckle anchors, kept at weight 0: finger bones rotate when you make a fist.
        var pc = FindType("VRC.SDK3.Dynamics.Constraint.Components.VRCParentConstraint");
        void Weights(AnimationClip c, params float[] w) { for (int i = 0; i < w.Length; i++) Const(c, pre + TOY, pc, "Sources.source" + i + ".Weight", w[i]); }
        d["Hold_Mouth"] = Clip(folder, "Hold_Mouth", false, c => Weights(c, 1, 0, 0, 0, 0));
        d["Hold_LeftHand"] = Clip(folder, "Hold_LeftHand", false, c => Weights(c, 0, 1, 0, 0, 0));
        d["Hold_RightHand"] = Clip(folder, "Hold_RightHand", false, c => Weights(c, 0, 0, 0, 1, 0));
        d["Empty"] = Clip(folder, "ChewToy_Empty", false, c => { });
        return d;
    }

    // ---------------------------------------------------------------- animator
    static void BuildAnimator(string pathPrefix, string name, string clipFolder)
    {
        var clips = BuildClips(pathPrefix, clipFolder);
        var path = R + "/Animator/" + name + ".controller";
        AssetDatabase.DeleteAsset(path);
        var ac = AnimatorController.CreateAnimatorControllerAtPath(path);
        ac.AddParameter(P_TOY, AnimatorControllerParameterType.Bool);
        ac.AddParameter(P_CHEW, AnimatorControllerParameterType.Bool);
        ac.AddParameter(P_SQUEAK, AnimatorControllerParameterType.Bool);
        ac.AddParameter(P_VOL, AnimatorControllerParameterType.Float);
        foreach (var b in new[] { P_HELD_L, P_HELD_R, P_GRAB_ON, P_TOUCH_L, P_TOUCH_R, "IsLocal" })
            ac.AddParameter(b, AnimatorControllerParameterType.Bool);
        ac.AddParameter("GestureLeft", AnimatorControllerParameterType.Int);   // VRChat built-ins
        ac.AddParameter("GestureRight", AnimatorControllerParameterType.Int);
        var ps = ac.parameters;
        ps.First(p => p.name == P_CHEW).defaultBool = true;
        ps.First(p => p.name == P_GRAB_ON).defaultBool = true;
        ps.First(p => p.name == P_VOL).defaultFloat = DEFAULT_VOLUME;
        ac.parameters = ps;

        // Layer 0 already exists ("Base Layer") – rename it and add the rest.
        var layers = ac.layers;
        layers[0].name = "ChewToy Visibility";
        ac.layers = layers;
        ac.AddLayer("ChewToy Chewing");
        ac.AddLayer("ChewToy Squeak");
        ac.AddLayer("ChewToy Volume");
        ac.AddLayer("ChewToy Grab Logic");
        ac.AddLayer("ChewToy Hold Pose");
        layers = ac.layers;
        foreach (var l in layers) l.defaultWeight = 1f;
        ac.layers = layers;

        // Visibility: Hide <-> Show (instant; GameObject toggles can't blend)
        var sm = ac.layers[0].stateMachine;
        var hide = State(sm, "Toy_Hide", clips["Toy_Hide"], 0);
        var show = State(sm, "Toy_Show", clips["Toy_Show"], 1);
        sm.defaultState = hide;
        Tr(hide, show, 0, AnimatorConditionMode.If, P_TOY);
        Tr(show, hide, 0, AnimatorConditionMode.IfNot, P_TOY);

        // Chewing: independent of visibility; smooth 0.2 s blend in/out
        sm = ac.layers[1].stateMachine;
        var still = State(sm, "Chewing_Disabled", clips["Chewing_Disabled"], 0);
        var chew = State(sm, "Chewing_Idle", clips["Chewing_Idle"], 1);
        sm.defaultState = still;
        // chews only while in the mouth (pauses while held in a hand)
        TrAll(still, chew, .2f, (AnimatorConditionMode.If, 0, P_CHEW), (AnimatorConditionMode.IfNot, 0, P_HELD_L), (AnimatorConditionMode.IfNot, 0, P_HELD_R));
        Tr(chew, still, .2f, AnimatorConditionMode.IfNot, P_CHEW);
        Tr(chew, still, .2f, AnimatorConditionMode.If, P_HELD_L);
        Tr(chew, still, .2f, AnimatorConditionMode.If, P_HELD_R);

        // Squeak: Idle -> Trigger (one shot) -> Release (wait for button up) -> Idle
        sm = ac.layers[2].stateMachine;
        var idle = State(sm, "Squeak_Reset", clips["Squeak_Reset"], 0);
        var trig = State(sm, "Squeak_Trigger", clips["Squeak_Trigger"], 1);
        var rel = State(sm, "Squeak_Release", clips["Squeak_Reset"], 2);
        sm.defaultState = idle;
        Tr(idle, trig, 0, AnimatorConditionMode.If, P_SQUEAK);
        var done = trig.AddTransition(rel);
        done.hasExitTime = true; done.exitTime = 1f; done.duration = 0; done.hasFixedDuration = true;
        Tr(rel, idle, 0, AnimatorConditionMode.IfNot, P_SQUEAK);

        // Volume: 1D blend tree drives AudioSource.volume
        sm = ac.layers[3].stateMachine;
        var vs = ac.CreateBlendTreeInController("Volume", out var tree, 3);
        tree.name = "Volume";
        tree.blendType = BlendTreeType.Simple1D;
        tree.blendParameter = P_VOL;
        tree.useAutomaticThresholds = false;
        tree.AddChild(clips["Volume_Min"], 0f);
        tree.AddChild(clips["Volume_Max"], 1f);
        vs.writeDefaultValues = false;
        sm.defaultState = vs;

        // Grab logic (runs only for the wearer): touch the toy with a hand + make a fist -> held.
        // Open that hand (or hide the toy / disable grabbing) -> back to the mouth.
        // Writes the synced HeldL/HeldR bools via local-only parameter drivers.
        sm = ac.layers[4].stateMachine;
        var free = State(sm, "Free", clips["Empty"], 0);
        var holdL = State(sm, "HoldLeft", clips["Empty"], 1);
        var holdR = State(sm, "HoldRight", clips["Empty"], 2);
        sm.defaultState = free;
        Driver(free, (P_HELD_L, 0), (P_HELD_R, 0));
        Driver(holdL, (P_HELD_L, 1), (P_HELD_R, 0));
        Driver(holdR, (P_HELD_L, 0), (P_HELD_R, 1));
        foreach (var (hold, touch, gesture) in new[] { (holdL, P_TOUCH_L, "GestureLeft"), (holdR, P_TOUCH_R, "GestureRight") })
        {
            TrAll(free, hold, 0, (AnimatorConditionMode.If, 0, "IsLocal"), (AnimatorConditionMode.If, 0, P_GRAB_ON),
                  (AnimatorConditionMode.If, 0, P_TOY), (AnimatorConditionMode.If, 0, touch), (AnimatorConditionMode.Equals, GESTURE_FIST, gesture));
            TrAll(hold, free, 0, (AnimatorConditionMode.NotEqual, GESTURE_FIST, gesture));
            TrAll(hold, free, 0, (AnimatorConditionMode.IfNot, 0, P_TOY));
            TrAll(hold, free, 0, (AnimatorConditionMode.IfNot, 0, P_GRAB_ON));
        }

        // Hold pose (runs for everyone, from the synced bools): switch the constraint source weights
        sm = ac.layers[5].stateMachine;
        var inMouth = State(sm, "Hold_Mouth", clips["Hold_Mouth"], 0);
        var inL = State(sm, "Hold_LeftHand", clips["Hold_LeftHand"], 1);
        var inR = State(sm, "Hold_RightHand", clips["Hold_RightHand"], 2);
        sm.defaultState = inMouth;
        Tr(inMouth, inL, .1f, AnimatorConditionMode.If, P_HELD_L);
        Tr(inMouth, inR, .1f, AnimatorConditionMode.If, P_HELD_R);
        TrAll(inL, inMouth, .1f, (AnimatorConditionMode.IfNot, 0, P_HELD_L), (AnimatorConditionMode.IfNot, 0, P_HELD_R));
        TrAll(inR, inMouth, .1f, (AnimatorConditionMode.IfNot, 0, P_HELD_L), (AnimatorConditionMode.IfNot, 0, P_HELD_R));
        Tr(inL, inR, .1f, AnimatorConditionMode.If, P_HELD_R);
        Tr(inR, inL, .1f, AnimatorConditionMode.If, P_HELD_L);

        EditorUtility.SetDirty(ac);
        Log.Add("Animator " + name + ": " + string.Join(", ", ac.layers.Select(l => l.name)));
    }

    static AnimatorState State(AnimatorStateMachine sm, string n, Motion m, int row)
    {
        var s = sm.AddState(n, new Vector3(300, 60 + row * 70));
        s.motion = m;
        s.writeDefaultValues = false;
        return s;
    }

    static void Tr(AnimatorState a, AnimatorState b, float dur, AnimatorConditionMode mode, string p) =>
        TrAll(a, b, dur, (mode, 0, p));

    static void TrAll(AnimatorState a, AnimatorState b, float dur, params (AnimatorConditionMode mode, float threshold, string p)[] conds)
    {
        var t = a.AddTransition(b);
        t.hasExitTime = false; t.duration = dur; t.hasFixedDuration = true;
        foreach (var c in conds) t.AddCondition(c.mode, c.threshold, c.p);
    }

    static void Driver(AnimatorState s, params (string name, float value)[] sets)
    {
        var d = s.AddStateMachineBehaviour<VRC.SDK3.Avatars.Components.VRCAvatarParameterDriver>();
        d.localOnly = true;
        d.parameters = sets.Select(x => new VRC.SDKBase.VRC_AvatarParameterDriver.Parameter
        {
            type = VRC.SDKBase.VRC_AvatarParameterDriver.ChangeType.Set, name = x.name, value = x.value
        }).ToList();
    }

    // ---------------------------------------------------------------- menus & params
    static VRCExpressionsMenu BuildMenus(out VRCExpressionsMenu root)
    {
        Texture2D Icon(string n) => Load<Texture2D>("/Textures/Icons/Icon_" + n + ".png");
        var sub = Asset<VRCExpressionsMenu>("/Menus/ChewToy_Menu.asset");
        sub.controls = new List<Ctl>
        {
            new Ctl { name = "Toy Visibility", icon = Icon("Toy"), type = Ctl.ControlType.Toggle, parameter = new Ctl.Parameter { name = P_TOY }, value = 1 },
            new Ctl { name = "Chewing", icon = Icon("Chew"), type = Ctl.ControlType.Toggle, parameter = new Ctl.Parameter { name = P_CHEW }, value = 1 },
            new Ctl { name = "Squeak!", icon = Icon("Squeak"), type = Ctl.ControlType.Button, parameter = new Ctl.Parameter { name = P_SQUEAK }, value = 1 },
            new Ctl { name = "Squeak Volume", icon = Icon("Volume"), type = Ctl.ControlType.RadialPuppet, parameter = new Ctl.Parameter { name = "" },
                      subParameters = new[] { new Ctl.Parameter { name = P_VOL } }, labels = new Ctl.Label[0] },
            new Ctl { name = "Grab Enabled", icon = Icon("Grab"), type = Ctl.ControlType.Toggle, parameter = new Ctl.Parameter { name = P_GRAB_ON }, value = 1 },
        };
        EditorUtility.SetDirty(sub);
        root = Asset<VRCExpressionsMenu>("/Menus/ChewToy_RootMenu.asset");
        root.controls = new List<Ctl>
        {
            new Ctl { name = "Chew Toy", icon = Icon("ChewToyMenu"), type = Ctl.ControlType.SubMenu, subMenu = sub, parameter = new Ctl.Parameter { name = "" } }
        };
        EditorUtility.SetDirty(root);
        return sub;
    }

    static VRCExpressionParameters BuildParameters()
    {
        var p = Asset<VRCExpressionParameters>("/Menus/ChewToy_Parameters.asset");
        p.parameters = new[]
        {
            new VRCExpressionParameters.Parameter { name = P_TOY, valueType = VRCExpressionParameters.ValueType.Bool, defaultValue = 0, saved = true, networkSynced = true },
            new VRCExpressionParameters.Parameter { name = P_CHEW, valueType = VRCExpressionParameters.ValueType.Bool, defaultValue = 1, saved = true, networkSynced = true },
            new VRCExpressionParameters.Parameter { name = P_SQUEAK, valueType = VRCExpressionParameters.ValueType.Bool, defaultValue = 0, saved = false, networkSynced = true },
            new VRCExpressionParameters.Parameter { name = P_VOL, valueType = VRCExpressionParameters.ValueType.Float, defaultValue = DEFAULT_VOLUME, saved = true, networkSynced = true },
            new VRCExpressionParameters.Parameter { name = P_HELD_L, valueType = VRCExpressionParameters.ValueType.Bool, defaultValue = 0, saved = false, networkSynced = true },
            new VRCExpressionParameters.Parameter { name = P_HELD_R, valueType = VRCExpressionParameters.ValueType.Bool, defaultValue = 0, saved = false, networkSynced = true },
            new VRCExpressionParameters.Parameter { name = P_GRAB_ON, valueType = VRCExpressionParameters.ValueType.Bool, defaultValue = 1, saved = true, networkSynced = false },
        };
        EditorUtility.SetDirty(p);
        Log.Add("Parameters: " + p.CalcTotalCost() + " synced bits");
        return p;
    }

    // ---------------------------------------------------------------- prefabs
    static GameObject Hierarchy(string rootName, Dictionary<string, Material> mats)
    {
        var root = new GameObject(rootName);
        var toy = Child(root, "Toy");
        var chew = Child(toy, "ChewPivot");
        var squish = Child(chew, "SquishPivot");
        var mesh = Child(squish, "ChewToy_Mesh");
        var fbxMeshes = AssetDatabase.LoadAllAssetsAtPath(R + "/Models/ChewToy.fbx").OfType<Mesh>().ToArray();
        mesh.AddComponent<MeshFilter>().sharedMesh = fbxMeshes.First(m => m.name == "ChewToy_Bone");
        var mr = mesh.AddComponent<MeshRenderer>();
        mr.sharedMaterial = mats["Plush"];
        mr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.On;
        mr.lightProbeUsage = UnityEngine.Rendering.LightProbeUsage.BlendProbes;

        var sq = Child(toy, "Squeak");
        var src = sq.AddComponent<AudioSource>();
        src.clip = Load<AudioClip>("/Audio/ChewToy_Squeak.wav");
        src.playOnAwake = true; src.loop = false;
        src.volume = DEFAULT_VOLUME; src.spatialBlend = 1f; src.dopplerLevel = 0;
        src.rolloffMode = AudioRolloffMode.Logarithmic; src.minDistance = 0.5f; src.maxDistance = 8f;
        src.priority = 128;
        AddSpatialAudio(sq);
        sq.SetActive(false);

        // Grab: hand contacts on the toy (wearer only), palm anchors, and a constraint on Toy
        var zone = Child(toy, "GrabZone");
        AddReceiver(zone, P_TOUCH_L, "HandL", "FingerL");
        AddReceiver(zone, P_TOUCH_R, "HandR", "FingerR");
        var pcT = FindType("VRC.SDK3.Dynamics.Constraint.Components.VRCParentConstraint");
        var con = toy.AddComponent(pcT);
        AddSource(con, root.transform, 1f);                       // source0: mouth
        foreach (var a in ANCHORS) AddSource(con, Child(root, a).transform, 0f);   // sources 1-4: palm anchors
        Set(con, "IsActive", true);
        Set(con, "Locked", true);
        return root;
    }

    static void AddReceiver(GameObject go, string param, params string[] tags)
    {
        var c = go.AddComponent(FindType("VRC.SDK3.Dynamics.Contact.Components.VRCContactReceiver"));
        SetEnum(c, "shapeType", "Sphere");
        Set(c, "radius", 0.075f);           // covers the 14 cm toy, scales with the prefab
        Set(c, "allowSelf", true);
        Set(c, "allowOthers", false);       // only your own hands can grab it
        Set(c, "localOnly", true);
        SetEnum(c, "receiverType", "Constant");
        Set(c, "parameter", param);
        Set(c, "collisionTags", tags.ToList());
    }

    static void AddSource(Component constraint, Transform t, float weight)
    {
        var f = constraint.GetType().GetField("Sources");
        object list = f.GetValue(constraint);
        var srcT = list.GetType().GetMethod("Add").GetParameters()[0].ParameterType;
        object src = Activator.CreateInstance(srcT);
        Set(src, "SourceTransform", t);
        Set(src, "Weight", weight);
        Set(src, "ParentPositionOffset", Vector3.zero);
        Set(src, "ParentRotationOffset", Vector3.zero);
        list.GetType().GetMethod("Add").Invoke(list, new[] { src });
        f.SetValue(constraint, list);
    }

    static void AddSpatialAudio(GameObject go)
    {
        var t = FindType("VRC.SDK3.Avatars.Components.VRCSpatialAudioSource") ?? FindType("VRCSpatialAudioSource");
        if (t == null) { Log.Add("WARN: VRCSpatialAudioSource not found"); return; }
        var c = go.AddComponent(t);
        Set(c, "Gain", 0f);          // dB
        Set(c, "Near", 0f);
        Set(c, "Far", 8f);           // hearing distance (metres) – adjustable
        Set(c, "VolumetricRadius", 0f);
        Set(c, "EnableSpatialization", true);
        Set(c, "UseAudioSourceVolumeCurve", false);
    }

    static GameObject Child(GameObject parent, string n)
    {
        var g = new GameObject(n);
        g.transform.SetParent(parent.transform, false);
        return g;
    }

    static void BuildPrefabs(Dictionary<string, Material> mats, VRCExpressionsMenu rootMenu, VRCExpressionParameters prms)
    {
        var fx = Load<RuntimeAnimatorController>("/Animator/ChewToy_FX.controller");

        // ---- Manual: VRC Parent Constraint to the Head, controller paths start with "ChewToy_Manual/"
        var manual = Hierarchy("ChewToy_Manual", mats);
        var pc = FindType("VRC.SDK3.Dynamics.Constraint.Components.VRCParentConstraint");
        if (pc != null) { var c = manual.AddComponent(pc); Set(c, "IsActive", false); Set(c, "Locked", false); }
        else Log.Add("WARN: VRCParentConstraint not found");
        foreach (var a in ANCHORS) { var c = manual.transform.Find(a).gameObject.AddComponent(pc); Set(c, "IsActive", false); }
        Save(manual, "ChewToy_Manual");

        // ---- VRCFury: FullController + ArmatureLink(Head)
        var api = FindType("com.vrcfury.api.FuryComponents");
        if (api == null) Log.Add("SKIP VRCFury prefab: VRCFury not installed in build project");
        else
        {
            var go = Hierarchy("ChewToy_VRCFury", mats);
            var full = api.GetMethod("CreateFullController").Invoke(null, new object[] { go });
            Call(full, "AddController", fx, Enum.Parse(FindType("VRC.SDK3.Avatars.Components.VRCAvatarDescriptor+AnimLayerType"), "FX"));
            Call(full, "AddMenu", rootMenu, "");
            Call(full, "AddParams", prms);
            var link = api.GetMethod("CreateArmatureLink").Invoke(null, new object[] { go });
            link.GetType().GetMethod("LinkTo", new[] { typeof(HumanBodyBones), typeof(string) }).Invoke(link, new object[] { HumanBodyBones.Head, "" });
            Call(link, "SetAlign", false);     // keep the mouth position you set in the scene
            Call(link, "SetRecursive", false);
            for (int i = 0; i < ANCHORS.Length; i++)
            {   // palm anchors snap onto the hand bones (fallback: first bone that exists)
                var al = api.GetMethod("CreateArmatureLink").Invoke(null, new object[] { go.transform.Find(ANCHORS[i]).gameObject });
                foreach (var b in ANCHOR_BONES[i])
                    al.GetType().GetMethod("LinkTo", new[] { typeof(HumanBodyBones), typeof(string) }).Invoke(al, new object[] { b, "" });
                Call(al, "SetAlign", true);
                Call(al, "SetRecursive", false);
            }
            Save(go, "ChewToy_VRCFury");
        }

        // ---- Modular Avatar: Bone Proxy(Head) + Merge Animator + Parameters + Menu Installer
        var mergeT = FindType("nadena.dev.modular_avatar.core.ModularAvatarMergeAnimator");
        if (mergeT == null) Log.Add("SKIP Modular Avatar prefab: Modular Avatar not installed in build project");
        else
        {
            var go = Hierarchy("ChewToy_ModularAvatar", mats);
            var bp = go.AddComponent(FindType("nadena.dev.modular_avatar.core.ModularAvatarBoneProxy"));
            Set(bp, "boneReference", HumanBodyBones.Head);
            SetEnum(bp, "attachmentMode", "AsChildKeepWorldPose");
            for (int i = 0; i < ANCHORS.Length; i++)
            {
                var abp = go.transform.Find(ANCHORS[i]).gameObject.AddComponent(bp.GetType());
                Set(abp, "boneReference", ANCHOR_BONES[i][0]);
                SetEnum(abp, "attachmentMode", "AsChildAtRoot");
            }

            var merge = go.AddComponent(mergeT);
            Set(merge, "animator", fx);
            SetEnum(merge, "layerType", "FX");
            SetEnum(merge, "pathMode", "Relative");
            Set(merge, "deleteAttachedAnimator", true);
            Set(merge, "matchAvatarWriteDefaults", true);
            SetEnum(merge, "mergeAnimatorMode", "Append");

            var mp = go.AddComponent(FindType("nadena.dev.modular_avatar.core.ModularAvatarParameters"));
            var listField = mp.GetType().GetField("parameters");
            var cfgT = listField.FieldType.GetGenericArguments()[0];
            var list = (System.Collections.IList)Activator.CreateInstance(listField.FieldType);
            foreach (var p in prms.parameters)
            {
                object cfg = Activator.CreateInstance(cfgT);
                cfg = SetS(cfg, "nameOrPrefix", p.name);
                cfg = SetS(cfg, "remapTo", "");
                cfg = SetS(cfg, "internalParameter", false);
                cfg = SetS(cfg, "isPrefix", false);
                cfg = SetEnumS(cfg, "syncType", p.valueType == VRCExpressionParameters.ValueType.Float ? "Float" : "Bool");
                cfg = SetS(cfg, "localOnly", !p.networkSynced);
                cfg = SetS(cfg, "defaultValue", p.defaultValue);
                cfg = SetS(cfg, "hasExplicitDefaultValue", true);
                cfg = SetS(cfg, "saved", p.saved);
                list.Add(cfg);
            }
            listField.SetValue(mp, list);

            var inst = go.AddComponent(FindType("nadena.dev.modular_avatar.core.ModularAvatarMenuInstaller"));
            Set(inst, "menuToAppend", rootMenu);
            Save(go, "ChewToy_ModularAvatar");
        }
    }

    static void Save(GameObject go, string name)
    {
        PrefabUtility.SaveAsPrefabAsset(go, R + "/Prefabs/" + name + ".prefab", out var ok);
        UnityEngine.Object.DestroyImmediate(go);
        if (!ok) throw new Exception("Failed to save prefab " + name);
        Log.Add("Prefab " + name);
    }

    // ---------------------------------------------------------------- verification
    static void Verify()
    {
        AssetDatabase.Refresh();
        var errors = new List<string>();
        foreach (var name in new[] { "ChewToy_FX", "ChewToy_FX_Manual" })
        {
            var ac = Load<AnimatorController>("/Animator/" + name + ".controller");
            if (ac.layers.Length != 6) errors.Add(name + ": expected 6 layers");
            foreach (var l in ac.layers)
                foreach (var s in l.stateMachine.states)
                {
                    if (s.state.motion == null) errors.Add(name + "/" + l.name + "/" + s.state.name + ": no motion");
                    if (s.state.writeDefaultValues) errors.Add(name + ": WD on in " + s.state.name);
                }
        }
        var bindings = new Dictionary<string, string[]>();
        foreach (var prefab in new[] { "ChewToy_Manual", "ChewToy_VRCFury", "ChewToy_ModularAvatar" })
        {
            var go = Load<GameObject>("/Prefabs/" + prefab + ".prefab");
            if (go == null) continue;
            var pre = prefab == "ChewToy_Manual" ? "ChewToy_Manual/" : "";
            var clipFolder = prefab == "ChewToy_Manual" ? "/Animations/Manual/" : "/Animations/";
            foreach (var clipName in new[] { "Toy_Show", "Chewing_Idle", "Squeak_Trigger", "Volume_Max", "Hold_LeftHand", "Hold_RightHand" })
            {
                var clip = Load<AnimationClip>(clipFolder + clipName + ".anim");
                foreach (var b in AnimationUtility.GetCurveBindings(clip))
                {
                    var rel = pre.Length > 0 ? b.path.Substring(pre.Length) : b.path;
                    var t = go.transform.Find(rel);
                    if (t == null) errors.Add(prefab + ": clip " + clipName + " path not found: " + b.path);
                    else if (b.type != typeof(GameObject) && t.GetComponent(b.type) == null) errors.Add(prefab + ": missing " + b.type.Name + " at " + rel);
                }
            }
            var missing = go.GetComponentsInChildren<Component>(true).Count(c => c == null);
            if (missing > 0) errors.Add(prefab + ": " + missing + " missing scripts");
            Log.Add("Verified prefab " + prefab + " (" + go.GetComponents<Component>().Length + " root components: "
                    + string.Join(", ", go.GetComponents<Component>().Select(c => c.GetType().Name)) + ")");
        }
        var mesh = AssetDatabase.LoadAllAssetsAtPath(R + "/Models/ChewToy.fbx").OfType<Mesh>().ToArray();
        Log.Add("Meshes: " + string.Join(", ", mesh.Select(m => m.name + " " + m.triangles.Length / 3 + " tris, bounds " + m.bounds.size.ToString("F3"))));
        if (errors.Count > 0) throw new Exception("Verification failed:\n" + string.Join("\n", errors));
        Log.Add("Verification passed");
    }

    // ---------------------------------------------------------------- helpers
    static T Load<T>(string rel) where T : UnityEngine.Object => AssetDatabase.LoadAssetAtPath<T>(R + rel);

    static T Asset<T>(string rel) where T : ScriptableObject
    {
        var a = Load<T>(rel);
        if (a == null) { a = ScriptableObject.CreateInstance<T>(); AssetDatabase.CreateAsset(a, R + rel); }
        return a;
    }

    static Type FindType(string fullName) => AppDomain.CurrentDomain.GetAssemblies()
        .Select(a => { try { return a.GetType(fullName); } catch { return null; } })
        .FirstOrDefault(t => t != null)
        ?? AppDomain.CurrentDomain.GetAssemblies().SelectMany(a => { try { return a.GetTypes(); } catch { return new Type[0]; } })
            .FirstOrDefault(t => t.Name == fullName);

    static void Call(object o, string m, params object[] args)
    {
        var mi = o.GetType().GetMethods().First(x => x.Name == m && x.GetParameters().Length == args.Length);
        mi.Invoke(o, args);
    }

    static void Set(object o, string f, object v)
    {
        var fi = o.GetType().GetField(f, BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.Instance);
        if (fi != null) { fi.SetValue(o, v); return; }
        var pi = o.GetType().GetProperty(f, BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.Instance);
        if (pi != null && pi.CanWrite) { pi.SetValue(o, v); return; }
        Log.Add("WARN: no field " + o.GetType().Name + "." + f);
    }

    static void SetEnum(object o, string f, string value)
    {
        var fi = o.GetType().GetField(f, BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.Instance);
        if (fi == null) { Log.Add("WARN: no enum field " + o.GetType().Name + "." + f); return; }
        fi.SetValue(o, Enum.Parse(fi.FieldType, value));
    }

    // struct-safe setters (return the boxed copy)
    static object SetS(object o, string f, object v) { Set(o, f, v); return o; }
    static object SetEnumS(object o, string f, string v) { SetEnum(o, f, v); return o; }
}
