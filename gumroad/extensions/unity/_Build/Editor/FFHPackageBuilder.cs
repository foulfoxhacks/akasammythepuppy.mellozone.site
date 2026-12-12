using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using FoulFoxHacks.Assets;
using FoulFoxHacks.Assets.Editor;
using UnityEditor;
using UnityEngine;
using VRC.SDK3.Avatars.Components;
using Object = UnityEngine.Object;

public static class FFHPackageBuilder
{
    const string Root = "Assets/FoulFoxHacks";
    const string Core = Root + "/Core";
    static bool flip;

    class Spec
    {
        public string id, name, folder, fbx, version, prefix, pkgName;
        public FFHFitMode fit; public HumanBodyBones bone; public float ring, front;
        public Vector3 fitPos;
    }

    public static void Reimport()
    {
        AssetDatabase.ImportAsset(Core, ImportAssetOptions.ImportRecursive | ImportAssetOptions.ForceUpdate);
        AssetDatabase.ImportAsset("Assets/_Build", ImportAssetOptions.ImportRecursive | ImportAssetOptions.ForceUpdate);
        Debug.Log("FFH_REIMPORT_OK");
    }

    public static void Smoke()
    {
        var defs = new[] { "Laurel Crown", "Star Pendant" }.Select(n => AssetDatabase.LoadAssetAtPath<FFHAssetDefinition>(Root + "/" + n + "/" + n + " Definition.asset")).ToList();
        SmokeTest(defs, Environment.GetEnvironmentVariable("FFH_OUT"));
        Debug.Log("FFH_SMOKE_DONE");
    }

    public static void Build()
    {
        var outDir = Environment.GetEnvironmentVariable("FFH_OUT");
        AssetDatabase.Refresh();
        foreach (var d in new[] { Root + "/Laurel Crown/Generated", Root + "/Star Pendant/Generated" }) AssetDatabase.DeleteAsset(d);

        var crown = new Spec { id = "LaurelCrown", name = "Laurel Crown", folder = Root + "/Laurel Crown", fbx = "LaurelCrown.fbx", version = "1.1.0",
            prefix = "FFH_Crown_", fit = FFHFitMode.HeadRing, bone = HumanBodyBones.Head, ring = 0.1f, fitPos = new Vector3(0, 1.35f, 0.02f),
            pkgName = "LaurelCrown_by_Sammy_v1.1.0.unitypackage" };
        var pendant = new Spec { id = "StarPendant", name = "Star Pendant", folder = Root + "/Star Pendant", fbx = "StarPendant.fbx", version = "1.0.0",
            prefix = "FFH_Pendant_", fit = FFHFitMode.NeckPendant, bone = HumanBodyBones.Chest, ring = 0.062f, front = 0.1f, fitPos = new Vector3(0, 1.22f, 0),
            pkgName = "StarPendant_by_Sammy_v1.0.0.unitypackage" };

        // Decide the model orientation once, from the pendant (it hangs in front of the neck).
        ImportSettings(pendant); ImportSettings(crown);
        var pfbx = AssetDatabase.LoadAssetAtPath<GameObject>(pendant.folder + "/" + pendant.fbx);
        var pm = pfbx.GetComponentsInChildren<MeshFilter>(true).First(m => m.name == "Pendant").sharedMesh;
        flip = pm.bounds.center.z < 0;
        Debug.Log("FFH_ORIENT pendant centre=" + pm.bounds.center + " flip=" + flip);

        var defs = new List<(Spec, FFHAssetDefinition)> { (crown, BuildAsset(crown)), (pendant, BuildAsset(pendant)) };
        AssetDatabase.SaveAssets();

        foreach (var (sp, _) in defs)
            AssetDatabase.ExportPackage(new[] { Core, sp.folder }, Path.Combine(outDir, sp.pkgName), ExportPackageOptions.Recurse);
        Debug.Log("FFH_EXPORT_OK");

        SmokeTest(defs.Select(x => x.Item2).ToList(), outDir);
    }

    static void ImportSettings(Spec sp)
    {
        var mi = (ModelImporter)AssetImporter.GetAtPath(sp.folder + "/" + sp.fbx);
        mi.materialImportMode = ModelImporterMaterialImportMode.None;
        mi.animationType = ModelImporterAnimationType.Generic; mi.avatarSetup = ModelImporterAvatarSetup.NoAvatar;
        mi.importBlendShapes = true; mi.importAnimation = false; mi.isReadable = false;
        mi.SaveAndReimport();
        foreach (var t in new[] { "BaseColor", "Mask" })
        {
            var ti = (TextureImporter)AssetImporter.GetAtPath(sp.folder + "/Textures/" + sp.id + "_" + t + ".png");
            ti.sRGBTexture = t == "BaseColor"; ti.alphaSource = t == "Mask" ? TextureImporterAlphaSource.FromInput : TextureImporterAlphaSource.None;
            ti.maxTextureSize = 2048; ti.textureCompression = TextureImporterCompression.CompressedHQ;
            ti.SaveAndReimport();
        }
    }

    static FFHControlDef C(string id, string label, FFHControlKind k, string param, string[] paths, float min, float max, float def, string prop = null, bool req = false) =>
        new FFHControlDef { id = id, label = label, kind = k, param = param, paths = paths, min = min, max = max, defaultValue = def, property = prop, required = req };

    static FFHAssetDefinition BuildAsset(Spec sp)
    {
        // ---- material
        var mat = new Material(Shader.Find("FoulFoxHacks/Custom Asset")) { name = sp.id };
        mat.SetTexture("_MainTex", AssetDatabase.LoadAssetAtPath<Texture2D>(sp.folder + "/Textures/" + sp.id + "_BaseColor.png"));
        mat.SetTexture("_MaskMap", AssetDatabase.LoadAssetAtPath<Texture2D>(sp.folder + "/Textures/" + sp.id + "_Mask.png"));

        // ---- hierarchy: Root (settings) > Fit > Model > meshes
        var root = new GameObject(sp.name);
        var fit = new GameObject(FFHCore.FitName); fit.transform.SetParent(root.transform, false); fit.transform.localPosition = sp.fitPos;
        var model = new GameObject("Model"); model.transform.SetParent(fit.transform, false);
        if (flip) model.transform.localRotation = Quaternion.Euler(0, 180, 0);
        var inst = (GameObject)PrefabUtility.InstantiatePrefab(AssetDatabase.LoadAssetAtPath<GameObject>(sp.folder + "/" + sp.fbx));
        PrefabUtility.UnpackPrefabInstance(inst, PrefabUnpackMode.Completely, InteractionMode.AutomatedAction);
        var parts = inst.GetComponent<Renderer>() != null ? new List<Transform> { inst.transform } : inst.transform.Cast<Transform>().ToList();
        foreach (var t in parts) t.SetParent(model.transform, false);
        if (inst != null && !parts.Contains(inst.transform)) Object.DestroyImmediate(inst);

        string[] matPaths; FFHControlDef[] controls; var p = sp.prefix;
        string cordPath = "", pivotPath = "";
        if (sp.fit == FFHFitMode.HeadRing)
        {
            var mesh = "Fit/Model/LaurelCrown";
            matPaths = new[] { mesh };
            mat.SetFloat("_TravelMode", 1);
            controls = new[]
            {
                C("On", "Crown On/Off", FFHControlKind.ObjectToggle, p + "On", new[] { mesh }, 0, 1, 1, req: true),
                C("Size", "Size", FFHControlKind.ScaleRadial, p + "Size", new[] { mesh }, 0.5f, 2f, 1f / 3f),
                C("Color", "Color", FFHControlKind.MaterialRadial, p + "Hue", matPaths, 0, 1, 0, "_HueShift"),
                C("Glow", "Glow", FFHControlKind.MaterialRadial, p + "Glow", matPaths, 0, 4, 0, "_Glow"),
                C("AudioLink", "AudioLink", FFHControlKind.MaterialToggle, p + "AudioLink", matPaths, 0, 1, 0, "_AudioLinkOn"),
                C("Rainbow", "Rainbow", FFHControlKind.MaterialToggle, p + "Rainbow", matPaths, 0, 1, 0, "_Rainbow"),
            };
        }
        else
        {
            var charm = model.transform.Find("Pendant");
            var b = charm.GetComponent<MeshFilter>().sharedMesh.bounds;
            var pivot = new GameObject("Charm Pivot").transform;
            pivot.SetParent(model.transform, false);
            pivot.localPosition = new Vector3(b.center.x, b.max.y, b.center.z);
            charm.SetParent(pivot, true);
            mat.SetFloat("_TravelMode", 0);
            mat.SetVector("_TravelCenter", b.center);
            mat.SetFloat("_TravelMin", 0.006f); mat.SetFloat("_TravelMax", 0.042f);
            cordPath = "Fit/Model/Cord"; pivotPath = "Fit/Model/Charm Pivot";
            matPaths = new[] { pivotPath + "/Pendant", cordPath };
            controls = new[]
            {
                C("On", "Pendant On/Off", FFHControlKind.ObjectToggle, p + "On", new[] { "Fit/Model" }, 0, 1, 1, req: true),
                C("Cord", "Cord On/Off", FFHControlKind.ObjectToggle, p + "Cord", new[] { cordPath }, 0, 1, 1),
                C("Size", "Size", FFHControlKind.ScaleRadial, p + "Size", new[] { pivotPath }, 0.5f, 2f, 1f / 3f),
                C("Color", "Color", FFHControlKind.MaterialRadial, p + "Hue", matPaths, 0, 1, 0, "_HueShift"),
                C("Glow", "Glow", FFHControlKind.MaterialRadial, p + "Glow", matPaths, 0, 4, 0.15f, "_Glow"),
                C("AudioLink", "AudioLink", FFHControlKind.MaterialToggle, p + "AudioLink", matPaths, 0, 1, 0, "_AudioLinkOn"),
                C("Rainbow", "Rainbow", FFHControlKind.MaterialToggle, p + "Rainbow", matPaths, 0, 1, 0, "_Rainbow"),
            };
        }
        AssetDatabase.CreateAsset(mat, sp.folder + "/" + sp.id + ".mat");
        foreach (var r in root.GetComponentsInChildren<Renderer>(true)) r.sharedMaterials = r.sharedMaterials.Select(_ => mat).ToArray();

        // ---- definition
        var def = ScriptableObject.CreateInstance<FFHAssetDefinition>();
        def.assetId = sp.id; def.displayName = sp.name; def.version = sp.version;
        def.material = mat; def.fitMode = sp.fit; def.defaultBone = sp.bone; def.ringRadius = sp.ring; def.frontDepth = sp.front;
        def.cordPath = cordPath; def.charmPivotPath = pivotPath;
        def.controls = controls.ToList();
        def.controller = FFHCore.BuildController(def, root, sp.folder);

        var s = root.AddComponent<FFHAssetSettings>();
        s.assetId = sp.id; s.attachBone = sp.bone; s.menuName = sp.name; s.fitCenter = sp.fitPos;
        FFHCore.EnsureControls(s, def);
        s.generatedMaterial = mat;

        var prefabPath = sp.folder + "/" + sp.name + ".prefab";
        def.prefab = PrefabUtility.SaveAsPrefabAsset(root, prefabPath);
        AssetDatabase.CreateAsset(def, sp.folder + "/" + sp.name + " Definition.asset");

        // ---- ready-made prefabs for each installer (drag & drop without the window)
        var (controlsMenu, wrapper, prms) = FFHCore.BuildMenu(def, null, sp.folder, sp.name);
        foreach (var be in FFHBackends.All)
        {
            var go = Object.Instantiate(def.prefab); go.name = sp.name;
            var gs = go.GetComponent<FFHAssetSettings>();
            if (gs == null)
            {
                Debug.Log("FFH_WARN settings missing on prefab instance; components=" + string.Join(",", go.GetComponents<Component>().Select(c => c == null ? "null" : c.GetType().Name)));
                gs = go.AddComponent<FFHAssetSettings>(); gs.assetId = sp.id; gs.attachBone = sp.bone; gs.menuName = sp.name; FFHCore.EnsureControls(gs, def);
            }
            gs.backend = be.Kind;
            FFHCore.Wire(gs, def, be, def.controller, controlsMenu, wrapper, prms, false);
            PrefabUtility.SaveAsPrefabAsset(go, sp.folder + "/" + sp.name + " (" + be.DisplayName + ").prefab");
            Object.DestroyImmediate(go);
        }
        Object.DestroyImmediate(root);
        EditorUtility.SetDirty(def);
        Debug.Log("FFH_RENDERERS " + sp.name + ": " + string.Join(",", def.prefab.GetComponentsInChildren<Renderer>(true).Select(r => r.name + "=" + r.GetType().Name)));
        Debug.Log("FFH_ASSET_OK " + sp.name + " backends=" + string.Join(",", FFHBackends.All.Select(x => x.DisplayName)));
        return def;
    }

    // ------------------------------------------------------------------ test on a real humanoid avatar
    static void SmokeTest(List<FFHAssetDefinition> defs, string outDir)
    {
        const string avPath = "Assets/_Test/TestAvatar.fbx";
        var mi = (ModelImporter)AssetImporter.GetAtPath(avPath);
        if (mi == null) { Debug.Log("FFH_SMOKE skipped (no test avatar)"); return; }
        if (mi.animationType != ModelImporterAnimationType.Human)
        {
            mi.animationType = ModelImporterAnimationType.Human; mi.avatarSetup = ModelImporterAvatarSetup.CreateFromThisModel; mi.SaveAndReimport();
        }
        foreach (var be in FFHBackends.All)
        {
            var av = (GameObject)PrefabUtility.InstantiatePrefab(AssetDatabase.LoadAssetAtPath<GameObject>(avPath));
            av.name = "Test Avatar " + be.DisplayName;
            var anim = av.GetComponent<Animator>();
            var desc = av.AddComponent<VRCAvatarDescriptor>();
            var head = anim.GetBoneTransform(HumanBodyBones.Head);
            var eyeB = anim.GetBoneTransform(HumanBodyBones.LeftEye);
            desc.ViewPosition = eyeB != null ? av.transform.InverseTransformPoint(eyeB.position) + new Vector3(0, 0, 0.04f) : av.transform.InverseTransformPoint(head.position) + new Vector3(0, 0.07f, 0.07f);
            Debug.Log("FFH_EYE bone=" + (eyeB != null) + " view=" + desc.ViewPosition);
            foreach (var d in defs)
            {
                var s = FFHCore.Add(desc, d, be.Kind);
                var comps = s.GetComponentsInChildren<Component>(true).Where(FFHBackends.IsBackendComponent).Select(c => c.GetType().Name);
                var prm = s.GetComponentsInChildren<Component>(true).Length;
                Debug.Log($"FFH_SMOKE {be.DisplayName} {d.displayName}: fitCenter={s.fitCenter} fitSize={s.fitSize} comps=[{string.Join(",", comps)}] " +
                          $"head={av.transform.InverseTransformPoint(head.position)}");
            }
            Render(av, Path.Combine(outDir, "fit_test_" + be.DisplayName.Replace(" ", "") + ".png"));
            Object.DestroyImmediate(av);
        }
        AssetDatabase.DeleteAsset(Root + "/Laurel Crown/Generated");
        AssetDatabase.DeleteAsset(Root + "/Star Pendant/Generated");
    }

    static void Render(GameObject av, string file)
    {
        var anim = av.GetComponent<Animator>();
        var head = anim.GetBoneTransform(HumanBodyBones.Head).position;
        var chest = (anim.GetBoneTransform(HumanBodyBones.Chest) ?? anim.GetBoneTransform(HumanBodyBones.Spine) ?? anim.GetBoneTransform(HumanBodyBones.Hips)).position;
        var lightGo = new GameObject("L"); var l = lightGo.AddComponent<Light>(); l.type = LightType.Directional; l.intensity = 1.2f;
        lightGo.transform.rotation = Quaternion.Euler(30, 160, 0);
        RenderSettings.ambientLight = new Color(0.6f, 0.6f, 0.65f);
        var camGo = new GameObject("C"); var cam = camGo.AddComponent<Camera>();
        cam.clearFlags = CameraClearFlags.SolidColor; cam.backgroundColor = new Color(0.16f, 0.12f, 0.22f); cam.fieldOfView = 30;
        var rt = new RenderTexture(900, 900, 24);
        var tex = new Texture2D(1800, 900, TextureFormat.RGB24, false);
        var focus = (head + chest) / 2;
        var dist = Vector3.Distance(head, chest) * 4.2f;
        for (int i = 0; i < 2; i++)
        {
            var dir = i == 0 ? av.transform.forward : (av.transform.forward + av.transform.right).normalized;
            cam.transform.position = focus + dir * dist + Vector3.up * dist * 0.15f;
            cam.transform.LookAt(focus);
            cam.targetTexture = rt; cam.Render();
            RenderTexture.active = rt; tex.ReadPixels(new Rect(0, 0, 900, 900), i * 900, 0); RenderTexture.active = null;
        }
        tex.Apply();
        File.WriteAllBytes(file, tex.EncodeToPNG());
        Object.DestroyImmediate(camGo); Object.DestroyImmediate(lightGo);
        Debug.Log("FFH_RENDER " + file);
    }
}
