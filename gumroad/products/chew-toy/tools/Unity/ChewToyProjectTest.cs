// Temporary test for a real avatar project (NOT shipped; delete after use).
// Opens a scene WITHOUT saving, clones the avatar, adds the chew toy to the clone only,
// renders close-ups of the fit, runs the VRChat SDK preprocess and checks the result.
// Args (env): CHEWTOY_SCENE, CHEWTOY_AVATAR (name substring), CHEWTOY_PREFAB, CHEWTOY_OUT (png dir),
//             CHEWTOY_OFFSET "fwd,up,side" metres relative to eye position, scaled by avatar height/1.6
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.Animations;
using UnityEditor.SceneManagement;
using UnityEngine;
using VRC.SDK3.Avatars.Components;
using VRC.SDK3.Avatars.ScriptableObjects;
using VRC.SDKBase.Editor.BuildPipeline;

public static class ChewToyProjectTest
{
    static readonly List<string> Errors = new List<string>();
    static void Ok(bool ok, string what) { if (ok) Debug.Log("[ChewToyTest] ok: " + what); else { Errors.Add(what); Debug.Log("[ChewToyTest] FAIL: " + what); } }
    static string Env(string k, string d) => string.IsNullOrEmpty(Environment.GetEnvironmentVariable(k)) ? d : Environment.GetEnvironmentVariable(k);

    public static void Run()
    {
        var consoleErrors = new List<string>();
        Application.logMessageReceived += (m, st, t) => { if ((t == LogType.Error || t == LogType.Exception) && !m.Contains("[ChewToyTest]")) consoleErrors.Add(m.Split('\n')[0]); };
        try { RunInner(consoleErrors); }
        catch (Exception e) { Errors.Add("exception: " + e); }
        foreach (var c in consoleErrors.Distinct()) Debug.Log("[ChewToyTest] console error: " + c);
        Debug.Log(Errors.Count == 0 ? "[ChewToyTest] ALL PASSED" : "[ChewToyTest] FAILED: " + string.Join(" | ", Errors));
    }

    static void RunInner(List<string> consoleErrors)
    {
        var scene = EditorSceneManager.OpenScene(Env("CHEWTOY_SCENE", "Assets/MasculineCanine/Canine.unity"), OpenSceneMode.Single);
        var avatars = scene.GetRootGameObjects().SelectMany(g => g.GetComponentsInChildren<VRCAvatarDescriptor>(false)).ToList();
        Debug.Log("[ChewToyTest] avatars in scene: " + string.Join(", ", avatars.Select(a => a.name + (a.gameObject.activeInHierarchy ? "" : "(inactive)"))));
        var want = Env("CHEWTOY_AVATAR", "Winterpaw");
        var orig = avatars.FirstOrDefault(a => a.name.Contains(want)) ?? avatars.First(a => a.gameObject.activeInHierarchy);
        Debug.Log("[ChewToyTest] testing avatar: " + orig.name);

        // snapshot of the original avatar's setup (must be unchanged afterwards)
        var origFx = orig.baseAnimationLayers.FirstOrDefault(l => l.type == VRCAvatarDescriptor.AnimLayerType.FX).animatorController as AnimatorController;
        int origFxLayers = origFx ? origFx.layers.Length : 0;
        int origParams = orig.expressionParameters ? orig.expressionParameters.parameters.Length : 0;
        int origMenu = orig.expressionsMenu ? orig.expressionsMenu.controls.Count : 0;
        float origCost = orig.expressionParameters ? orig.expressionParameters.CalcTotalCost() : 0;

        // work on a copy only
        var work = UnityEngine.Object.Instantiate(orig.gameObject);
        work.name = orig.name + " (ChewToy test)";
        orig.gameObject.SetActive(false);
        var desc = work.GetComponent<VRCAvatarDescriptor>();
        var anim = work.GetComponent<Animator>();
        var head = anim.GetBoneTransform(HumanBodyBones.Head);
        var root = work.transform;
        var eye = root.TransformPoint(desc.ViewPosition);
        float scale = Mathf.Max(0.3f, desc.ViewPosition.y / 1.5f);
        var o = Env("CHEWTOY_OFFSET", "0.07,-0.07,0").Split(',').Select(float.Parse).ToArray();
        var mouth = eye + root.forward * o[0] * scale + root.up * o[1] * scale + root.right * o[2] * scale;
        Debug.Log("[ChewToyTest] eye=" + eye.ToString("F3") + " head=" + head.position.ToString("F3") + " scale=" + scale.ToString("F2") + " mouth=" + mouth.ToString("F3"));

        var existing = root.GetComponentsInChildren<Transform>(true).FirstOrDefault(t => t.name.StartsWith("ChewToy_") && t.Find("Toy"));
        GameObject toy;
        if (existing != null)
        {   // already installed on the avatar: test exactly what's in the scene
            toy = existing.gameObject; mouth = toy.transform.position;
            Debug.Log("[ChewToyTest] using the chew toy already on the avatar at " + mouth.ToString("F3"));
        }
        else
        {
            var prefab = AssetDatabase.LoadAssetAtPath<GameObject>(Env("CHEWTOY_PREFAB", "Assets/VRChat-ChewToy/Prefabs/ChewToy_VRCFury.prefab"));
            toy = (GameObject)PrefabUtility.InstantiatePrefab(prefab, root);
            toy.transform.position = mouth;
            toy.transform.rotation = root.rotation;
            toy.transform.localScale = Vector3.one * float.Parse(Env("CHEWTOY_SCALE", "1"));
        }

        Render(work, eye, root, scale, "");
        var clone = UnityEngine.Object.Instantiate(work);
        clone.name = work.name + " built";
        var ok = VRCBuildPipelineCallbacks.OnPreprocessAvatar(clone);
        Ok(ok, "VRChat SDK preprocess succeeded (VRCFury/MA ran without errors)");
        if (!ok) return;

        var cdesc = clone.GetComponent<VRCAvatarDescriptor>();
        var chead = clone.GetComponent<Animator>().GetBoneTransform(HumanBodyBones.Head);
        var toyT = clone.GetComponentsInChildren<Transform>(true).First(t => t.name == "Toy" && t.GetComponentsInParent<Transform>(true).Any(a => a.name.Contains("ChewToy")));
        Ok(toyT.IsChildOf(chead), "toy is under the Head bone");
        Ok(Vector3.Distance(toyT.position, mouth) < 0.001f, "toy kept its mouth position");

        var fx = (AnimatorController)cdesc.baseAnimationLayers.First(l => l.type == VRCAvatarDescriptor.AnimLayerType.FX).animatorController;
        Debug.Log("[ChewToyTest] built FX layers (" + fx.layers.Length + "): " + string.Join(" | ", fx.layers.Select(l => l.name)));
        var clipNames = new HashSet<string>(fx.animationClips.Select(c => c.name));
        foreach (var c in new[] { "Toy_Show", "Toy_Hide", "Chewing_Idle", "Chewing_Disabled", "Squeak_Trigger", "Squeak_Reset", "Volume_Max" })
            Ok(clipNames.Any(n => n.StartsWith(c)), "clip " + c + " present in built FX");
        if (origFx) foreach (var l in origFx.layers.Skip(1))
            Ok(fx.layers.Any(x => x.name.Contains(l.name)) || l.stateMachine.states.Length <= 1, "your FX layer kept: " + l.name);

        var ps = cdesc.expressionParameters.parameters.Where(p => !string.IsNullOrEmpty(p.name)).ToList();
        Ok(ps.Select(p => p.name).Distinct().Count() == ps.Count, "no duplicate parameters");
        foreach (var s in new[] { "Toy", "Chew", "Squeak", "Volume" })
            Ok(ps.Count(p => p.name.EndsWith("ChewToy/" + s)) == 1, "parameter ChewToy/" + s + " installed once");
        if (orig.expressionParameters) foreach (var p in orig.expressionParameters.parameters.Where(p => !string.IsNullOrEmpty(p.name)))
            Ok(ps.Any(x => x.name == p.name || x.name.EndsWith(p.name)), "your parameter kept: " + p.name);
        float cost = cdesc.expressionParameters.CalcTotalCost();
        Debug.Log("[ChewToyTest] synced bits: " + origCost + " -> " + cost + " / " + VRCExpressionParameters.MAX_PARAMETER_COST);
        Ok(cost <= VRCExpressionParameters.MAX_PARAMETER_COST, "parameter budget fits (" + cost + "/" + VRCExpressionParameters.MAX_PARAMETER_COST + ")");

        var sub = Find(cdesc.expressionsMenu, "Chew Toy");
        Ok(sub != null && sub.controls.Count == 5, "'Chew Toy' submenu with 5 controls installed");
        var names = new HashSet<string>(ps.Select(p => p.name));
        if (sub != null) foreach (var c in sub.controls)
        {
            var pn = c.type == VRCExpressionsMenu.Control.ControlType.RadialPuppet ? c.subParameters[0].name : c.parameter.name;
            Ok(names.Contains(pn), "menu '" + c.name + "' -> " + pn);
        }
        if (orig.expressionsMenu) foreach (var c in orig.expressionsMenu.controls)
            Ok(cdesc.expressionsMenu.controls.Any(x => x.name == c.name) || Find(cdesc.expressionsMenu, c.name) != null || c.type != VRCExpressionsMenu.Control.ControlType.SubMenu, "your menu item kept: " + c.name);

        // every animated path from the chew-toy clips resolves on the built avatar
        int bad = 0, total = 0;
        foreach (var clip in fx.animationClips.Where(c => new[] { "Toy_", "Chewing", "Squeak", "Volume" }.Any(c.name.StartsWith)).Distinct())
            foreach (var b in AnimationUtility.GetCurveBindings(clip)) { total++; if (clone.transform.Find(b.path) == null) { bad++; Debug.Log("[ChewToyTest] unresolved: " + b.path); } }
        Ok(total > 0 && bad == 0, "all " + total + " chew-toy animation bindings resolve");

        // original untouched
        Ok((origFx ? origFx.layers.Length : 0) == origFxLayers, "your FX controller asset unchanged");
        Ok((orig.expressionParameters ? orig.expressionParameters.parameters.Length : 0) == origParams, "your parameters asset unchanged");
        Ok((orig.expressionsMenu ? orig.expressionsMenu.controls.Count : 0) == origMenu, "your menu asset unchanged");
        Ok(orig.GetComponentsInChildren<Transform>(true).Count(t => t.name.StartsWith("ChewToy_") && t.Find("Toy")) <= 1, "no extra chew toy added to your avatar");

        ChewToyTest.GrabChecks(clone, fx, cdesc, Ok);
        HeldTest(work, clone);
        PerfStats(work, "before build (with toy)");
        Debug.Log("[ChewToyTest] scene is NOT saved; dirty=" + scene.isDirty);
    }

    static void Render(GameObject avatar, Vector3 eye, Transform root, float scale, string prefix, Vector3? lookAt = null)
    {
        var dir = Env("CHEWTOY_OUT", Path.GetTempPath());
        var lightGo = new GameObject("tmpLight"); var light = lightGo.AddComponent<Light>();
        light.type = LightType.Directional; light.intensity = 1.1f; lightGo.transform.rotation = Quaternion.LookRotation(-root.forward + Vector3.down * 0.6f + root.right * 0.3f);
        var camGo = new GameObject("tmpCam"); var cam = camGo.AddComponent<Camera>();
        cam.clearFlags = CameraClearFlags.SolidColor; cam.backgroundColor = new Color(0.25f, 0.27f, 0.3f);
        cam.fieldOfView = 30; cam.nearClipPlane = 0.01f;
        var rt = new RenderTexture(900, 900, 24); cam.targetTexture = rt;
        var target = lookAt ?? (eye + root.forward * 0.05f * scale + Vector3.down * 0.06f * scale);
        var views = new Dictionary<string, Vector3>
        {
            ["front"] = root.forward, ["side"] = root.right, ["threequarter"] = (root.forward + root.right * 0.8f + Vector3.up * 0.2f).normalized,
        };
        foreach (var v in views)
        {
            camGo.transform.position = target + v.Value * 0.75f * scale;
            camGo.transform.LookAt(target);
            cam.Render();
            RenderTexture.active = rt;
            var tex = new Texture2D(rt.width, rt.height, TextureFormat.RGB24, false);
            tex.ReadPixels(new Rect(0, 0, rt.width, rt.height), 0, 0); tex.Apply();
            File.WriteAllBytes(Path.Combine(dir, "chewtoy_" + prefix + v.Key + ".png"), tex.EncodeToPNG());
            RenderTexture.active = null;
        }
        Debug.Log("[ChewToyTest] renders written to " + dir);
        UnityEngine.Object.DestroyImmediate(camGo); UnityEngine.Object.DestroyImmediate(lightGo);
    }

    static void PerfStats(GameObject go, string label)
    {
        int tris = go.GetComponentsInChildren<MeshFilter>(true).Where(f => f.sharedMesh).Sum(f => f.sharedMesh.triangles.Length / 3)
                 + go.GetComponentsInChildren<SkinnedMeshRenderer>(true).Where(s => s.sharedMesh).Sum(s => s.sharedMesh.triangles.Length / 3);
        int mats = go.GetComponentsInChildren<Renderer>(true).Sum(r => r.sharedMaterials.Length);
        int audio = go.GetComponentsInChildren<AudioSource>(true).Length;
        Debug.Log("[ChewToyTest] stats " + label + ": " + tris + " tris, " + mats + " material slots, " + audio + " audio sources");
    }

    static VRCExpressionsMenu Find(VRCExpressionsMenu m, string name, int d = 0)
    {
        if (m == null || d > 5) return null;
        foreach (var c in m.controls.Where(c => c.type == VRCExpressionsMenu.Control.ControlType.SubMenu))
        {
            if (c.name == name) return c.subMenu;
            var r = Find(c.subMenu, name, d + 1); if (r != null) return r;
        }
        return null;
    }

    // Curl the built avatar's right hand into a fist, switch the constraint to the right hand,
    // let the VRChat SDK solve constraints in edit mode, check the toy lands at the fitted grip, render it.
    static void HeldTest(GameObject work, GameObject clone)
    {
        work.SetActive(false);
        var anim = clone.GetComponent<Animator>();
        var toy = clone.GetComponentsInChildren<Transform>(true).First(t => t.name == "Toy" && t.Find("GrabZone"));
        var expectedOk = ChewToy.ChewToyGripFitter.GripPose(anim, true, toy.lossyScale.x, out var wantPos, out var wantRot);

        // fist: curl right-hand finger muscles
        var hph = new HumanPoseHandler(anim.avatar, clone.transform);
        var pose = new HumanPose(); hph.GetHumanPose(ref pose);
        for (int i = 0; i < HumanTrait.MuscleCount; i++)
        {
            var n = HumanTrait.MuscleName[i];
            if (n.StartsWith("RightHand.") && n.Contains("Stretched")) pose.muscles[i] = float.Parse(Env("CHEWTOY_CURL", "-1"));
        }
        hph.SetHumanPose(ref pose);
        // keep the avatar where it was (SetHumanPose can move the root)
        clone.transform.position = Vector3.zero; clone.transform.rotation = Quaternion.identity;

        var pcT = toy.GetComponents<Component>().First(c => c.GetType().Name == "VRCParentConstraint");
        var so = new SerializedObject(pcT);
        float[] w = { 0, 0, 0, 1, 0 };
        for (int i = 0; i < 5; i++) so.FindProperty("Sources.source" + i + ".Weight").floatValue = w[i];
        so.ApplyModifiedPropertiesWithoutUndo();
        Debug.Log("[ChewToyTest] right-hand offsets: pos " + so.FindProperty("Sources.source3.ParentPositionOffset").vector3Value.ToString("F3")
                  + " rot " + so.FindProperty("Sources.source3.ParentRotationOffset").vector3Value.ToString("F1"));

        // Ask the SDK itself to bake offsets for the toy placed at the fitted grip, and compare with ours.
        var ours3 = (so.FindProperty("Sources.source3.ParentPositionOffset").vector3Value, Quaternion.Euler(so.FindProperty("Sources.source3.ParentRotationOffset").vector3Value));
        var ours4 = (so.FindProperty("Sources.source4.ParentPositionOffset").vector3Value, Quaternion.Euler(so.FindProperty("Sources.source4.ParentRotationOffset").vector3Value));
        foreach (var i in new[] { 3 })
        {   // wipe ours so the SDK has to compute them from scratch
            so.FindProperty("Sources.source" + i + ".ParentPositionOffset").vector3Value = Vector3.zero;
            so.FindProperty("Sources.source" + i + ".ParentRotationOffset").vector3Value = Vector3.zero;
        }
        so.ApplyModifiedPropertiesWithoutUndo();
        toy.SetPositionAndRotation(wantPos, wantRot);
        var bake = pcT.GetType().GetMethods(System.Reflection.BindingFlags.Public | System.Reflection.BindingFlags.NonPublic | System.Reflection.BindingFlags.Instance)
            .Where(m => m.Name == "TryBakeCurrentOffsets" || m.Name == "ActivateConstraint").ToList();
        Debug.Log("[ChewToyTest] bake methods: " + string.Join(" | ", bake.Select(m => m.ToString())));
        bool baked = false;
        foreach (var m in bake.OrderBy(m => m.Name == "ActivateConstraint" ? 0 : 1))
        {
            try
            {
                var r = m.Invoke(pcT, m.GetParameters().Select(p => p.HasDefaultValue ? p.DefaultValue : (p.ParameterType.IsValueType ? Activator.CreateInstance(p.ParameterType) : null)).ToArray());
                Debug.Log("[ChewToyTest] " + m.Name + " -> " + r); baked = true; break;
            }
            catch (Exception e) { Debug.Log("[ChewToyTest] " + m.Name + " threw: " + (e.InnerException ?? e).Message); }
        }
        so.Update();
        foreach (var (i, ours) in new[] { (3, ours3) })
        {
            var sdkPos = so.FindProperty("Sources.source" + i + ".ParentPositionOffset").vector3Value;
            var sdkRot = Quaternion.Euler(so.FindProperty("Sources.source" + i + ".ParentRotationOffset").vector3Value);
            float dp = Vector3.Distance(sdkPos, ours.Item1), dr = Quaternion.Angle(sdkRot, ours.Item2);
            Debug.Log("[ChewToyTest] source" + i + " SDK-baked pos " + sdkPos.ToString("F4") + " ours " + ours.Item1.ToString("F4") + " (Δ " + dp.ToString("F5") + ", " + dr.ToString("F2") + "°)");
            Ok(baked && dp < 0.0005f && dr < 0.5f, "our source" + i + " offset equals the SDK's own baked offset");
        }
        Ok(expectedOk, "grip pose computed from the hand bones");

        var hand = anim.GetBoneTransform(HumanBodyBones.RightHand);
        var lookAt = toy.position;
        Render(clone, lookAt, clone.transform, 0.55f, "held_", lookAt);
        work.SetActive(true);
    }

    static bool SolveConstraints(Component constraint)
    {
        var mgr = AppDomain.CurrentDomain.GetAssemblies().Select(a => a.GetType("VRC.Dynamics.VRCConstraintManager")).FirstOrDefault(t => t != null);
        if (mgr == null) return false;
        var flags = System.Reflection.BindingFlags.Public | System.Reflection.BindingFlags.NonPublic | System.Reflection.BindingFlags.Static;
        mgr.GetProperty("CanExecuteConstraintJobsInEditMode", flags)?.SetValue(null, true);
        if (!(bool)mgr.GetProperty("IsInitialized", flags).GetValue(null)) mgr.GetMethod("Initialize", flags)?.Invoke(null, mgr.GetMethod("Initialize", flags).GetParameters().Select(p => p.HasDefaultValue ? p.DefaultValue : null).ToArray());
        var beh = (Behaviour)constraint; beh.enabled = false; beh.enabled = true;   // (re)register
        foreach (var name in new[] { "Sdk_ManuallyRefreshGroups", "UpdateConstraints", "PostUpdateConstraints" })
        {
            var m = mgr.GetMethod(name, flags);
            if (m == null) continue;
            try { m.Invoke(null, m.GetParameters().Select(p => p.HasDefaultValue ? p.DefaultValue : (p.ParameterType.IsValueType ? Activator.CreateInstance(p.ParameterType) : null)).ToArray()); }
            catch (Exception e) { Debug.Log("[ChewToyTest] " + name + " threw: " + (e.InnerException ?? e).Message); }
        }
        return true;
    }
}
