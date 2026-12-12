// Build-time integration test (NOT shipped). Puts each framework prefab on a real humanoid avatar,
// runs the VRChat SDK preprocess (which runs VRCFury / Modular Avatar), and checks the result.
// Run: Unity -batchmode -quit -projectPath <proj> -executeMethod ChewToyTest.Run
using System;
using System.Collections.Generic;
using System.Linq;
using UnityEditor;
using UnityEditor.Animations;
using UnityEngine;
using VRC.SDK3.Avatars.Components;
using VRC.SDK3.Avatars.ScriptableObjects;
using VRC.SDKBase.Editor.BuildPipeline;

public static class ChewToyTest
{
    const string R = "Assets/VRChat-ChewToy";

    public static void Run()
    {
        var errors = new List<string>();
        Application.logMessageReceived += (msg, st, type) =>
        {
            if ((type == LogType.Error || type == LogType.Exception) && !msg.Contains("[ChewToyTest]"))
                errors.Add("console: " + msg.Split('\n')[0]);
        };
        var fbx = AssetDatabase.FindAssets("t:Model", new[] { "Assets/_Test" }).Select(AssetDatabase.GUIDToAssetPath).First();
        foreach (var prefabName in new[] { "ChewToy_VRCFury", "ChewToy_ModularAvatar" })
        {
            var prefab = AssetDatabase.LoadAssetAtPath<GameObject>(R + "/Prefabs/" + prefabName + ".prefab");
            if (prefab == null) { Debug.Log("[ChewToyTest] skip " + prefabName + " (not built)"); continue; }
            try { TestOne(fbx, prefab, errors); }
            catch (Exception e) { errors.Add(prefabName + ": " + e); }
        }
        foreach (var e in errors) Debug.Log("[ChewToyTest] ERROR " + e);
        Debug.Log(errors.Count == 0 ? "[ChewToyTest] ALL PASSED" : "[ChewToyTest] FAILED (" + errors.Count + ")");
    }

    static void TestOne(string fbxPath, GameObject prefab, List<string> errors)
    {
        string tag = "[" + prefab.name + "] ";
        void Check(bool ok, string what) { if (!ok) errors.Add(tag + what); else Debug.Log("[ChewToyTest] " + tag + "ok: " + what); }

        // --- a fake "existing" avatar setup that must survive untouched
        AssetDatabase.DeleteAsset("Assets/_Test/Gen");
        AssetDatabase.CreateFolder("Assets/_Test", "Gen");
        var fx = AnimatorController.CreateAnimatorControllerAtPath("Assets/_Test/Gen/Existing_FX.controller");
        fx.layers[0].name = "Base"; fx.AddLayer("Existing Gestures"); fx.AddParameter("ExistingParam", AnimatorControllerParameterType.Bool);
        {   // a non-trivial existing layer (exit-time transitions can't be optimised away)
            var clipA = new AnimationClip { name = "ExistingA" }; clipA.SetCurve("Body", typeof(GameObject), "m_IsActive", AnimationCurve.Constant(0, 1, 1));
            var clipB = new AnimationClip { name = "ExistingB" }; clipB.SetCurve("Body", typeof(GameObject), "m_IsActive", AnimationCurve.Constant(0, 1, 0));
            AssetDatabase.AddObjectToAsset(clipA, fx); AssetDatabase.AddObjectToAsset(clipB, fx);
            var esm = fx.layers[1].stateMachine;
            var a = esm.AddState("A"); a.motion = clipA; var b = esm.AddState("B"); b.motion = clipB;
            var t1 = a.AddTransition(b); t1.hasExitTime = true; t1.exitTime = 0.5f; t1.AddCondition(AnimatorConditionMode.If, 0, "ExistingParam");
            var t2 = b.AddTransition(a); t2.hasExitTime = true; t2.exitTime = 0.5f; t2.AddCondition(AnimatorConditionMode.IfNot, 0, "ExistingParam");
        }
        var menu = ScriptableObject.CreateInstance<VRCExpressionsMenu>();
        menu.controls.Add(new VRCExpressionsMenu.Control { name = "Existing Toggle", type = VRCExpressionsMenu.Control.ControlType.Toggle,
            parameter = new VRCExpressionsMenu.Control.Parameter { name = "ExistingParam" } });
        AssetDatabase.CreateAsset(menu, "Assets/_Test/Gen/Existing_Menu.asset");
        var prms = ScriptableObject.CreateInstance<VRCExpressionParameters>();
        prms.parameters = new[] { new VRCExpressionParameters.Parameter { name = "ExistingParam", valueType = VRCExpressionParameters.ValueType.Bool, saved = true, networkSynced = true } };
        AssetDatabase.CreateAsset(prms, "Assets/_Test/Gen/Existing_Params.asset");
        AssetDatabase.SaveAssets();

        var avatar = (GameObject)PrefabUtility.InstantiatePrefab(AssetDatabase.LoadAssetAtPath<GameObject>(fbxPath));
        PrefabUtility.UnpackPrefabInstance(avatar, PrefabUnpackMode.Completely, InteractionMode.AutomatedAction);
        avatar.name = "TestAvatar";
        var desc = avatar.AddComponent<VRCAvatarDescriptor>();
        desc.customizeAnimationLayers = true;
        desc.baseAnimationLayers = new[]
        {
            new VRCAvatarDescriptor.CustomAnimLayer { type = VRCAvatarDescriptor.AnimLayerType.Base, isDefault = true },
            new VRCAvatarDescriptor.CustomAnimLayer { type = VRCAvatarDescriptor.AnimLayerType.Additive, isDefault = true },
            new VRCAvatarDescriptor.CustomAnimLayer { type = VRCAvatarDescriptor.AnimLayerType.Gesture, isDefault = true },
            new VRCAvatarDescriptor.CustomAnimLayer { type = VRCAvatarDescriptor.AnimLayerType.Action, isDefault = true },
            new VRCAvatarDescriptor.CustomAnimLayer { type = VRCAvatarDescriptor.AnimLayerType.FX, isDefault = false, animatorController = fx },
        };
        desc.specialAnimationLayers = new[]
        {
            new VRCAvatarDescriptor.CustomAnimLayer { type = VRCAvatarDescriptor.AnimLayerType.Sitting, isDefault = true },
            new VRCAvatarDescriptor.CustomAnimLayer { type = VRCAvatarDescriptor.AnimLayerType.TPose, isDefault = true },
            new VRCAvatarDescriptor.CustomAnimLayer { type = VRCAvatarDescriptor.AnimLayerType.IKPose, isDefault = true },
        };
        desc.customExpressions = true;
        desc.expressionsMenu = menu;
        desc.expressionParameters = prms;
        var head = avatar.GetComponent<Animator>().GetBoneTransform(HumanBodyBones.Head);
        Check(head != null, "avatar has a Head bone");
        desc.ViewPosition = head.position - avatar.transform.position + new Vector3(0, 0.05f, 0.08f);

        // --- user step: drag prefab onto the avatar root and put it in front of the head (the "mouth")
        var toy = (GameObject)PrefabUtility.InstantiatePrefab(prefab, avatar.transform);
        var mouth = head.position + avatar.transform.forward * 0.11f + Vector3.down * 0.02f;
        toy.transform.position = mouth;

        var clone = UnityEngine.Object.Instantiate(avatar);
        clone.name = "TestAvatar(Clone)";
        bool ok = VRCBuildPipelineCallbacks.OnPreprocessAvatar(clone);
        Check(ok, "VRChat SDK preprocess (runs " + (prefab.name.Contains("VRCFury") ? "VRCFury" : "Modular Avatar") + ") succeeded");

        var cdesc = clone.GetComponent<VRCAvatarDescriptor>();
        var chead = clone.GetComponent<Animator>().GetBoneTransform(HumanBodyBones.Head);
        var toyT = clone.GetComponentsInChildren<Transform>(true).FirstOrDefault(t => t.name == "Toy" && t.GetComponentsInParent<Transform>(true).Any(a => a.name.Contains("ChewToy")));
        foreach (var t in clone.GetComponentsInChildren<Transform>(true).Where(t => t.name.Contains("Toy") || t.name.Contains("Chew") || t.name.Contains("Squeak")))
            Debug.Log("[ChewToyTest] " + tag + "found: " + Path(t, clone.transform));
        Debug.Log("[ChewToyTest] " + tag + "clone=" + clone.name + " scene roots: " + string.Join(", ", clone.scene.GetRootGameObjects().Select(g => g.name)));
        Check(toyT != null, "toy object exists after build");
        if (toyT == null) return;
        var toyRoot = toyT.GetComponentsInParent<Transform>(true).First(a => a.name.Contains("ChewToy"));
        Check(toyRoot.IsChildOf(chead), "toy is parented under the Head bone (path: " + Path(toyRoot, clone.transform) + ")");
        Check(Vector3.Distance(toyT.position, mouth) < 0.001f, "toy kept its mouth position (Δ=" + Vector3.Distance(toyT.position, mouth).ToString("F4") + " m)");

        var outFx = cdesc.baseAnimationLayers.First(l => l.type == VRCAvatarDescriptor.AnimLayerType.FX).animatorController as AnimatorController;
        var layerNames = outFx.layers.Select(l => l.name).ToList();
        Debug.Log("[ChewToyTest] " + tag + "FX layers: " + string.Join(" | ", layerNames));
        Check(layerNames.Any(n => n.Contains("Existing Gestures")), "existing FX layer preserved");
        // VRCFury may fold simple toggle layers (Visibility, Volume) into its combined "LayerToTree" layer.
        var allClips = new HashSet<string>(outFx.animationClips.Select(c => c.name));
        foreach (var n in new[] { "ChewToy Visibility", "ChewToy Chewing", "ChewToy Squeak", "ChewToy Volume" })
        {
            int count = layerNames.Count(x => x.Contains(n));
            string clip = n.EndsWith("Visibility") ? "Toy_Show" : n.EndsWith("Volume") ? "Volume_Max" : null;
            bool folded = count == 0 && clip != null && allClips.Any(c => c.StartsWith(clip));
            Check(count == 1 || folded, "FX layer '" + n + "' merged exactly once" + (folded ? " (optimised into combined blend tree)" : ""));
        }

        var outParams = cdesc.expressionParameters.parameters.Where(p => !string.IsNullOrEmpty(p.name)).ToList();
        Debug.Log("[ChewToyTest] " + tag + "params: " + string.Join(", ", outParams.Select(p => p.name + (p.saved ? "(saved)" : "") + "=" + p.defaultValue)));
        Check(outParams.Any(p => p.name == "ExistingParam"), "existing parameter preserved");
        Check(outParams.Select(p => p.name).Distinct().Count() == outParams.Count, "no duplicate parameters");
        foreach (var suffix in new[] { "Toy", "Chew", "Squeak", "Volume" })
            Check(outParams.Count(p => p.name.EndsWith("ChewToy/" + suffix) || p.name.EndsWith("ChewToy_" + suffix) || p.name.Contains("ChewToy/" + suffix)) == 1,
                  "parameter for ChewToy/" + suffix + " installed once");
        var chew = outParams.First(p => p.name.Contains("ChewToy/Chew"));
        Check(chew.defaultValue == 1 && chew.saved, "Chewing defaults ON and is saved");
        Check(!outParams.First(p => p.name.Contains("ChewToy/Squeak")).saved, "Squeak is not saved");

        // every FX param used by chew-toy layers must exist in expression params (i.e. renames are consistent)
        var paramNames = new HashSet<string>(outParams.Select(p => p.name));
        foreach (var l in outFx.layers.Where(l => l.name.Contains("ChewToy")))
            foreach (var s in l.stateMachine.states)
                foreach (var t in s.state.transitions)
                    foreach (var c in t.conditions)
                        Check(paramNames.Contains(c.parameter) || new[] { "IsLocal", "GestureLeft", "GestureRight" }.Contains(c.parameter)
                              || (c.parameter.Contains("ChewToy/Touch") && outFx.parameters.Any(p => p.name == c.parameter)),
                              "layer " + l.name + " condition param '" + c.parameter + "' is an installed, built-in or contact param");

        // menu: root has Existing Toggle + Chew Toy submenu with 4 controls bound to installed params
        var root = cdesc.expressionsMenu;
        Check(root.controls.Any(c => c.name == "Existing Toggle"), "existing menu control preserved");
        var sub = FindSubmenu(root, "Chew Toy");
        Check(sub != null, "'Chew Toy' submenu installed");
        if (sub != null)
        {
            Debug.Log("[ChewToyTest] " + tag + "submenu: " + string.Join(", ", sub.controls.Select(c => c.name + "[" + c.type + ":" + (c.parameter?.name ?? "") + string.Join("", (c.subParameters ?? new VRCExpressionsMenu.Control.Parameter[0]).Select(p => p.name)) + "]")));
            Check(sub.controls.Count == 5, "submenu has 5 controls");
            foreach (var c in sub.controls)
            {
                var pn = c.type == VRCExpressionsMenu.Control.ControlType.RadialPuppet ? c.subParameters[0].name : c.parameter.name;
                Check(paramNames.Contains(pn), "menu control '" + c.name + "' drives installed param '" + pn + "'");
            }
        }

        // animation bindings resolve on the built avatar
        var anim = clone.GetComponent<Animator>();
        foreach (var clip in outFx.animationClips.Where(c => c.name.StartsWith("Toy_") || c.name.StartsWith("Chewing") || c.name.StartsWith("Squeak") || c.name.StartsWith("Volume")).Distinct())
            foreach (var b in AnimationUtility.GetCurveBindings(clip))
                Check(clone.transform.Find(b.path) != null, "binding resolves: " + clip.name + " -> " + b.path);

        Check(((AnimatorController)desc.baseAnimationLayers[4].animatorController).layers.Length == 2 && ((AnimatorController)desc.baseAnimationLayers[4].animatorController).layers[1].stateMachine.states.Length == 2, "original FX asset unmodified");
        Check(desc.expressionParameters.parameters.Length == 1 && desc.expressionsMenu.controls.Count == 1, "original menu/params assets unmodified");

        var src = toyT.Find("Squeak").GetComponent<AudioSource>();
        Check(!src.loop && src.playOnAwake && !toyT.Find("Squeak").gameObject.activeSelf, "squeak is one-shot, inactive until triggered");
        GrabChecks(clone, outFx, cdesc, (ok2, what) => Check(ok2, what));

        UnityEngine.Object.DestroyImmediate(clone);
        UnityEngine.Object.DestroyImmediate(avatar);
    }

    static VRCExpressionsMenu FindSubmenu(VRCExpressionsMenu m, string name, int depth = 0)
    {
        if (m == null || depth > 4) return null;
        foreach (var c in m.controls)
        {
            if (c.type != VRCExpressionsMenu.Control.ControlType.SubMenu) continue;
            if (c.name == name) return c.subMenu;
            var r = FindSubmenu(c.subMenu, name, depth + 1);
            if (r != null) return r;
        }
        return null;
    }

    static string Path(Transform t, Transform root) => t == root ? "" : (t.parent == root ? t.name : Path(t.parent, root) + "/" + t.name);

    // Shared grab-system checks on a BUILT avatar (used by ChewToyProjectTest too).
    public static void GrabChecks(GameObject clone, AnimatorController fx, VRCAvatarDescriptor cdesc, Action<bool, string> check)
    {
        var anim = clone.GetComponent<Animator>();
        var exprNames = new HashSet<string>(cdesc.expressionParameters.parameters.Where(p => !string.IsNullOrEmpty(p.name)).Select(p => p.name));
        var fxNames = new HashSet<string>(fx.parameters.Select(p => p.name));
        var heldL = exprNames.FirstOrDefault(n => n.EndsWith("ChewToy/HeldL"));
        var heldR = exprNames.FirstOrDefault(n => n.EndsWith("ChewToy/HeldR"));
        var grabOn = cdesc.expressionParameters.parameters.FirstOrDefault(p => p.name != null && p.name.EndsWith("ChewToy/GrabEnabled"));
        check(heldL != null && heldR != null, "synced HeldL/HeldR parameters installed (" + heldL + ", " + heldR + ")");
        check(grabOn != null && !grabOn.networkSynced && grabOn.saved && grabOn.defaultValue == 1, "GrabEnabled installed: local-only, saved, default on");

        // contact receivers: their parameter must be a real FX parameter after renaming
        var rcvT = AppDomain.CurrentDomain.GetAssemblies().Select(a => a.GetType("VRC.SDK3.Dynamics.Contact.Components.VRCContactReceiver")).First(t => t != null);
        var rcvs = clone.GetComponentsInChildren(rcvT, true).Where(c => c.transform.name == "GrabZone").ToList();
        check(rcvs.Count == 2, "2 hand contact receivers on the toy");
        foreach (var r in rcvs)
        {
            var pn = (string)rcvT.GetField("parameter").GetValue(r);
            var tags = (List<string>)rcvT.GetField("collisionTags").GetValue(r);
            check(fxNames.Contains(pn), "receiver param '" + pn + "' (" + string.Join("/", tags) + ") matches an FX parameter");
            check((bool)rcvT.GetField("allowSelf").GetValue(r) && !(bool)rcvT.GetField("allowOthers").GetValue(r), "receiver " + pn + " only reacts to your own hands");
        }

        // anchors sit on the hand bones
        foreach (var (name, bone) in new[] { ("HandAnchor_L_Wrist", HumanBodyBones.LeftHand), ("HandAnchor_L_Knuckle", HumanBodyBones.LeftMiddleProximal),
                                             ("HandAnchor_R_Wrist", HumanBodyBones.RightHand), ("HandAnchor_R_Knuckle", HumanBodyBones.RightMiddleProximal) })
        {
            // use the constraint's actual source transform for this anchor (frameworks may rename / wrap objects)
            int idx = Array.IndexOf(new[] { "HandAnchor_L_Wrist", "HandAnchor_L_Knuckle", "HandAnchor_R_Wrist", "HandAnchor_R_Knuckle" }, name) + 1;
            var toyT = clone.GetComponentsInChildren<Transform>(true).First(t => t.name == "Toy" && t.Find("GrabZone"));
            var pcT2 = AppDomain.CurrentDomain.GetAssemblies().Select(x => x.GetType("VRC.SDK3.Dynamics.Constraint.Components.VRCParentConstraint")).First(t => t != null);
            var a = new SerializedObject(toyT.GetComponent(pcT2)).FindProperty("Sources.source" + idx + ".SourceTransform").objectReferenceValue as Transform;
            var b = anim.GetBoneTransform(bone) ?? anim.GetBoneTransform(bone.ToString().StartsWith("Left") ? HumanBodyBones.LeftHand : HumanBodyBones.RightHand);
            float dist = a ? Vector3.Distance(a.position, b.position) : -1;
            check(a != null && dist < 0.001f && a.IsChildOf(b), name + " (constraint source " + idx + ") is on " + b.name + " (Δ=" + dist.ToString("F4") + ", path " + (a ? a.parent.name + "/" + a.name : "-") + ")");
        }

        // the Toy's constraint: source0 = mouth, sources 1-4 = anchors, all assigned
        var toy = clone.GetComponentsInChildren<Transform>(true).First(t => t.name == "Toy" && t.Find("GrabZone"));
        var pcT = AppDomain.CurrentDomain.GetAssemblies().Select(a => a.GetType("VRC.SDK3.Dynamics.Constraint.Components.VRCParentConstraint")).First(t => t != null);
        var con = toy.GetComponent(pcT);
        var so = new SerializedObject(con);
        var srcNames = Enumerable.Range(0, 5).Select(i => so.FindProperty("Sources.source" + i + ".SourceTransform").objectReferenceValue as Transform).ToList();
        check(srcNames.All(t => t != null), "Toy constraint has 5 sources: " + string.Join(", ", srcNames.Select(t => t ? t.name : "NULL")));
        check(so.FindProperty("Sources.source0.Weight").floatValue == 1f && so.FindProperty("IsActive").boolValue, "constraint active, starts in the mouth");

        // layers: grab logic + hold pose present; hold clips animate this constraint
        var layerNames = fx.layers.Select(l => l.name).ToList();
        check(layerNames.Any(n => n.Contains("ChewToy Grab Logic")), "Grab Logic layer merged");
        check(layerNames.Any(n => n.Contains("ChewToy Hold Pose")) || fx.animationClips.Any(c => c.name.StartsWith("Hold_RightHand")), "Hold Pose layer merged");
        var drivers = fx.layers.Where(l => l.name.Contains("Grab Logic")).SelectMany(l => l.stateMachine.states)
            .SelectMany(s => s.state.behaviours).OfType<VRC.SDK3.Avatars.Components.VRCAvatarParameterDriver>().ToList();
        check(drivers.Count == 3 && drivers.All(d => d.localOnly && d.parameters.All(p => exprNames.Contains(p.name))), "3 local-only drivers write the installed Held params");
        var hold = fx.animationClips.FirstOrDefault(c => c.name.StartsWith("Hold_RightHand"));
        check(hold != null && AnimationUtility.GetCurveBindings(hold).All(b => clone.transform.Find(b.path) == toy && b.type == pcT), "Hold_RightHand animates the Toy constraint weights");
    }
}
