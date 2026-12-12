using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.RegularExpressions;
using UnityEditor;
using UnityEditor.Animations;
using UnityEditor.SceneManagement;
using UnityEngine;
using VRC.SDK3.Avatars.Components;
using VRC.SDK3.Avatars.ScriptableObjects;
using Ctl = VRC.SDK3.Avatars.ScriptableObjects.VRCExpressionsMenu.Control;

namespace FoulFoxHacks.Assets.Editor
{
    /// Fitting, look, menu generation and backend wiring shared by every FoulFoxHacks asset.
    public static class FFHCore
    {
        public const string FitName = "Fit";

        // ------------------------------------------------------------ discovery
        public static List<FFHAssetDefinition> Definitions() =>
            AssetDatabase.FindAssets("t:FFHAssetDefinition")
                .Select(g => AssetDatabase.LoadAssetAtPath<FFHAssetDefinition>(AssetDatabase.GUIDToAssetPath(g)))
                .Where(d => d != null).OrderBy(d => d.displayName).ToList();

        public static FFHAssetDefinition Definition(string id) => Definitions().FirstOrDefault(d => d.assetId == id);

        public static FFHAssetSettings Find(VRCAvatarDescriptor av, string id) =>
            av.GetComponentsInChildren<FFHAssetSettings>(true).FirstOrDefault(s => s.assetId == id);

        static string Folder(Object o) => Path.GetDirectoryName(AssetDatabase.GetAssetPath(o)).Replace('\\', '/');

        public static void EnsureControls(FFHAssetSettings s, FFHAssetDefinition d)
        {
            foreach (var c in d.controls)
                if (s.controls.All(x => x.id != c.id))
                    s.controls.Add(new FFHControlState { id = c.id, enabled = true, defaultValue = c.defaultValue });
            s.controls.RemoveAll(x => d.controls.All(c => c.id != x.id));
            if (string.IsNullOrEmpty(s.menuName)) s.menuName = d.displayName;
        }

        public static FFHControlState State(FFHAssetSettings s, string id) => s.controls.FirstOrDefault(x => x.id == id);

        // ------------------------------------------------------------ add / remove
        public static FFHAssetSettings Add(VRCAvatarDescriptor av, FFHAssetDefinition d, FFHBackend backend)
        {
            var go = (GameObject)PrefabUtility.InstantiatePrefab(d.prefab, av.transform);
            Undo.RegisterCreatedObjectUndo(go, "Add " + d.displayName);
            PrefabUtility.UnpackPrefabInstance(go, PrefabUnpackMode.Completely, InteractionMode.AutomatedAction);
            go.name = d.displayName;
            go.transform.localPosition = Vector3.zero; go.transform.localRotation = Quaternion.identity; go.transform.localScale = Vector3.one;
            FFHBackends.Strip(go, false);
            var s = go.GetComponent<FFHAssetSettings>();
            if (s == null) s = go.AddComponent<FFHAssetSettings>();
            s.assetId = d.assetId; s.backend = backend; s.generatedMaterial = null;
            s.attachBone = d.defaultBone;
            var anim = av.GetComponent<Animator>();
            if (d.defaultBone == HumanBodyBones.Chest && anim != null && anim.isHuman && anim.GetBoneTransform(HumanBodyBones.UpperChest) != null)
                s.attachBone = HumanBodyBones.UpperChest;
            EnsureControls(s, d);
            AutoFit(av, s, d);
            Generate(av, s, d);
            return s;
        }

        // ------------------------------------------------------------ fitting
        static Transform AttachTarget(VRCAvatarDescriptor av, FFHAssetSettings s)
        {
            if (s.customAttach != null) return s.customAttach;
            var anim = av.GetComponent<Animator>();
            return anim != null && anim.isHuman ? anim.GetBoneTransform(s.attachBone) : null;
        }

        /// Vertices (avatar-root space) whose strongest bone weight is one of `bones`.
        static List<Vector3> Verts(VRCAvatarDescriptor av, HashSet<Transform> bones)
        {
            var pts = new List<Vector3>();
            var root = av.transform;
            foreach (var smr in av.GetComponentsInChildren<SkinnedMeshRenderer>(true))
            {
                if (smr.sharedMesh == null || smr.bones == null || smr.GetComponentInParent<FFHAssetSettings>(true) != null) continue;
                var bw = smr.sharedMesh.boneWeights;
                if (bw.Length == 0) continue;
                var baked = new Mesh();
                smr.BakeMesh(baked, true);
                var v = baked.vertices;
                var m = Matrix4x4.TRS(smr.transform.position, smr.transform.rotation, Vector3.one);
                for (int i = 0; i < v.Length && i < bw.Length; i++)
                {
                    var bi = bw[i].boneIndex0;
                    if (bones == null || (bi >= 0 && bi < smr.bones.Length && bones.Contains(smr.bones[bi])))
                        pts.Add(root.InverseTransformPoint(m.MultiplyPoint3x4(v[i])));
                }
                Object.DestroyImmediate(baked);
            }
            return pts;
        }

        static List<Vector3> Band(List<Vector3> pts, float y, float k, int want = 30)
        {
            List<Vector3> band = new List<Vector3>();
            for (var h = 0.012f * k; h < 0.25f * k; h *= 1.6f)
            {
                band = pts.Where(p => Mathf.Abs(p.y - y) < h).ToList();
                if (band.Count >= want) break;
            }
            return band;
        }

        public static void AutoFit(VRCAvatarDescriptor av, FFHAssetSettings s, FFHAssetDefinition d)
        {
            Undo.RecordObject(s, "Auto fit");
            var root = av.transform;
            var anim = av.GetComponent<Animator>();
            var human = anim != null && anim.isHuman;
            var eye = av.ViewPosition;
            if (human)
            {
                var eyes = new[] { HumanBodyBones.LeftEye, HumanBodyBones.RightEye }.Select(anim.GetBoneTransform).Where(t => t != null).ToList();
                if (eyes.Count > 0) eye.y = root.InverseTransformPoint(eyes.Aggregate(Vector3.zero, (a, t) => a + t.position) / eyes.Count).y;
            }
            var k = Mathf.Max(0.2f, eye.y / 1.5f);   // avatar size relative to a 1.5 m eye height

            if (d.fitMode == FFHFitMode.HeadRing)
            {
                var bone = AttachTarget(av, s);
                var bl = bone != null ? root.InverseTransformPoint(bone.position) : eye;
                var center = new Vector3(bl.x, eye.y + 0.06f * k, bl.z);
                var size = Vector3.one * k;
                if (bone != null)
                {
                    var band = Band(Verts(av, new HashSet<Transform> { bone }), eye.y + 0.06f * k, k);
                    if (band.Count >= 8)
                    {
                        float x0 = band.Min(p => p.x), x1 = band.Max(p => p.x), z0 = band.Min(p => p.z), z1 = band.Max(p => p.z);
                        center = new Vector3((x0 + x1) / 2, eye.y + 0.06f * k, (z0 + z1) / 2);
                        float hx = (x1 - x0) / 2 * 1.08f / d.ringRadius, hz = (z1 - z0) / 2 * 1.08f / d.ringRadius;
                        size = new Vector3(hx, (hx + hz) / 2, hz);
                    }
                }
                s.fitCenter = center; s.fitSize = size;
            }
            else // NeckPendant
            {
                var neck = human ? anim.GetBoneTransform(HumanBodyBones.Neck) : s.customAttach;
                var nl = neck != null ? root.InverseTransformPoint(neck.position) : new Vector3(0, eye.y - 0.12f * k, 0);
                var center = new Vector3(nl.x, nl.y + 0.01f * k, nl.z);
                var sc = k;
                if (neck != null)
                {
                    var band = Band(Verts(av, new HashSet<Transform> { neck }), nl.y + 0.02f * k, k);
                    if (band.Count >= 8)
                    {
                        var xs = band.Select(p => p.x).OrderBy(v => v).ToList(); var zs = band.Select(p => p.z).OrderBy(v => v).ToList();
                        float P(List<float> l, float q) => l[Mathf.Clamp(Mathf.RoundToInt(q * (l.Count - 1)), 0, l.Count - 1)];
                        float x0 = P(xs, 0.1f), x1 = P(xs, 0.9f), z0 = P(zs, 0.1f), z1 = P(zs, 0.9f);
                        center = new Vector3((x0 + x1) / 2, nl.y + 0.01f * k, (z0 + z1) / 2);
                        sc = Mathf.Clamp((x1 - x0) / 2 * 1.15f / d.ringRadius, 0.6f * k, 1.6f * k);
                    }
                }
                var depth = 1f;
                if (human)
                {
                    var chest = Verts(av, null).Where(p => p.y < center.y - 0.04f * k && p.y > center.y - 0.2f * k && Mathf.Abs(p.x - center.x) < 0.07f * k).ToList();
                    if (chest.Count > 0)
                    {
                        var zs2 = chest.Select(p => p.z).OrderBy(v => v).ToList();
                        var needed = zs2[(int)(0.98f * (zs2.Count - 1))] - center.z + 0.015f * k;
                        depth = Mathf.Clamp(needed / (d.frontDepth * sc), 0.8f, 3f);
                    }
                }
                s.fitCenter = center; s.fitSize = new Vector3(sc, k, sc * depth);
            }
            ApplyFit(av, s, d);
        }

        public static void ApplyFit(VRCAvatarDescriptor av, FFHAssetSettings s, FFHAssetDefinition d)
        {
            var fit = s.transform.Find(FitName);
            if (fit == null) return;
            Undo.RecordObject(fit, "Fit");
            var root = av.transform;
            fit.position = root.TransformPoint(s.fitCenter + s.offset);
            fit.rotation = root.rotation * Quaternion.Euler(s.rotation);
            fit.localScale = Vector3.Scale(s.fitSize, s.stretch) * s.scale;

            if (d.fitMode != FFHFitMode.NeckPendant) return;
            var cord = string.IsNullOrEmpty(d.cordPath) ? null : s.transform.Find(d.cordPath)?.GetComponent<SkinnedMeshRenderer>();
            if (cord != null && cord.sharedMesh != null)
            {
                Undo.RecordObject(cord, "Fit cord");
                void W(string n, float v) { var i = cord.sharedMesh.GetBlendShapeIndex(n); if (i >= 0) cord.SetBlendShapeWeight(i, Mathf.Clamp01(v) * 100); }
                W("Neck Wider", s.neckSize); W("Neck Narrower", -s.neckSize);
                W("Drop Longer", s.dropLength); W("Drop Shorter", -s.dropLength);
            }
            var pivot = string.IsNullOrEmpty(d.charmPivotPath) ? null : s.transform.Find(d.charmPivotPath);
            var basePivot = d.prefab != null && !string.IsNullOrEmpty(d.charmPivotPath) ? d.prefab.transform.Find(d.charmPivotPath) : null;
            if (pivot != null && basePivot != null)
            {
                Undo.RecordObject(pivot, "Fit charm");
                var dy = s.dropLength >= 0 ? -s.dropLength * d.dropLongerMeters : -s.dropLength * d.dropShorterMeters;
                pivot.localPosition = basePivot.localPosition + new Vector3(0, dy, 0);
            }
        }

        // ------------------------------------------------------------ look
        public static void ApplyLook(FFHAssetSettings s, FFHAssetDefinition d)
        {
            var m = s.generatedMaterial;
            if (m == null) return;
            Undo.RecordObject(m, "Look");
            m.SetColor("_Color", s.tint);
            m.SetFloat("_Metallic", s.metallic);
            m.SetFloat("_Glossiness", s.smoothness);
            m.SetFloat("_RainbowSpeed", s.rainbowSpeed);
            m.SetFloat("_ALBand", s.audioLinkBand);
            m.SetFloat("_ALStrength", s.audioLinkStrength);
            m.SetFloat("_ALSpread", s.audioLinkSpread);
            foreach (var c in d.controls)
            {
                var v = State(s, c.id)?.defaultValue ?? c.defaultValue;
                var val = Mathf.Lerp(c.min, c.max, c.IsBool ? (v > 0.5f ? 1 : 0) : v);
                if (c.kind == FFHControlKind.MaterialRadial || c.kind == FFHControlKind.MaterialToggle) m.SetFloat(c.property, val);
                if (c.kind == FFHControlKind.ScaleRadial)
                    foreach (var p in c.paths) { var t = s.transform.Find(p); if (t) { Undo.RecordObject(t, "Look"); t.localScale = Vector3.one * val; } }
            }
            foreach (var r in s.GetComponentsInChildren<Renderer>(true))
            {
                Undo.RecordObject(r, "Look");
                r.sharedMaterials = r.sharedMaterials.Select(_ => m).ToArray();
            }
        }

        // ------------------------------------------------------------ controller / menu / params
        static System.Type RendererType(GameObject prefab, string path)
        {
            var t = prefab.transform.Find(path);
            var r = t != null ? t.GetComponent<Renderer>() : null;
            return r != null ? r.GetType() : typeof(MeshRenderer);
        }

        /// Builds the FX controller (and its clips) for a definition. Used when packaging an asset.
        public static AnimatorController BuildController(FFHAssetDefinition d, GameObject prefab, string folder)
        {
            Directory.CreateDirectory(folder + "/Animations");
            var ctrl = AnimatorController.CreateAnimatorControllerAtPath(folder + "/" + d.assetId + "_FX.controller");
            ctrl.RemoveLayer(0);
            AnimationClip Clip(string name, System.Action<AnimationClip> fill)
            {
                var clip = new AnimationClip { name = name }; fill(clip);
                AssetDatabase.CreateAsset(clip, folder + "/Animations/" + name + ".anim"); return clip;
            }
            void Curves(AnimationClip clip, FFHControlDef c, AnimationCurve curve)
            {
                foreach (var p in c.paths)
                {
                    switch (c.kind)
                    {
                        case FFHControlKind.ObjectToggle:
                            AnimationUtility.SetEditorCurve(clip, EditorCurveBinding.FloatCurve(p, typeof(GameObject), "m_IsActive"), curve); break;
                        case FFHControlKind.ScaleRadial:
                            foreach (var ax in new[] { "x", "y", "z" })
                                AnimationUtility.SetEditorCurve(clip, EditorCurveBinding.FloatCurve(p, typeof(Transform), "m_LocalScale." + ax), curve);
                            break;
                        default:
                            AnimationUtility.SetEditorCurve(clip, EditorCurveBinding.FloatCurve(p, RendererType(prefab, p), "material." + c.property), curve); break;
                    }
                }
            }
            foreach (var c in d.controls)
            {
                var layer = d.displayName + " " + c.label;
                ctrl.AddParameter(new AnimatorControllerParameter
                {
                    name = c.param,
                    type = c.IsBool ? AnimatorControllerParameterType.Bool : AnimatorControllerParameterType.Float,
                    defaultBool = c.defaultValue > 0.5f, defaultFloat = c.defaultValue
                });
                ctrl.AddLayer(layer);
                var sm = ctrl.layers.Last().stateMachine;
                if (c.IsBool)
                {
                    var off = Clip(d.assetId + " " + c.id + " Off", cl => Curves(cl, c, AnimationCurve.Constant(0, 0, c.min)));
                    var on = Clip(d.assetId + " " + c.id + " On", cl => Curves(cl, c, AnimationCurve.Constant(0, 0, c.max)));
                    var sOff = sm.AddState("Off"); sOff.motion = off; sOff.writeDefaultValues = false;
                    var sOn = sm.AddState("On"); sOn.motion = on; sOn.writeDefaultValues = false;
                    sm.defaultState = c.defaultValue > 0.5f ? sOn : sOff;
                    var t1 = sOff.AddTransition(sOn); t1.hasExitTime = false; t1.duration = 0; t1.AddCondition(AnimatorConditionMode.If, 0, c.param);
                    var t2 = sOn.AddTransition(sOff); t2.hasExitTime = false; t2.duration = 0; t2.AddCondition(AnimatorConditionMode.IfNot, 0, c.param);
                }
                else
                {
                    var clip = Clip(d.assetId + " " + c.id, cl => Curves(cl, c, AnimationCurve.Linear(0, c.min, 1, c.max)));
                    var st = sm.AddState(c.label); st.motion = clip; st.writeDefaultValues = false;
                    st.timeParameterActive = true; st.timeParameter = c.param;
                }
            }
            var layers = ctrl.layers; foreach (var l in layers) l.defaultWeight = 1; ctrl.layers = layers;
            EditorUtility.SetDirty(ctrl);
            return ctrl;
        }

        public static (VRCExpressionsMenu controls, VRCExpressionsMenu wrapper, VRCExpressionParameters prms)
            BuildMenu(FFHAssetDefinition d, FFHAssetSettings s, string folder, string menuName)
        {
            var menu = ScriptableObject.CreateInstance<VRCExpressionsMenu>();
            var list = new List<VRCExpressionParameters.Parameter>();
            foreach (var c in d.controls)
            {
                var st = s != null ? State(s, c.id) : null;
                if (!c.required && st != null && !st.enabled) continue;
                var def = st?.defaultValue ?? c.defaultValue;
                list.Add(new VRCExpressionParameters.Parameter
                {
                    name = c.param, networkSynced = true, saved = s == null || s.saveSettings,
                    valueType = c.IsBool ? VRCExpressionParameters.ValueType.Bool : VRCExpressionParameters.ValueType.Float,
                    defaultValue = c.IsBool ? (def > 0.5f ? 1 : 0) : def
                });
                menu.controls.Add(c.IsBool
                    ? new Ctl { name = c.label, type = Ctl.ControlType.Toggle, parameter = new Ctl.Parameter { name = c.param }, value = 1 }
                    : new Ctl { name = c.label, type = Ctl.ControlType.RadialPuppet, subParameters = new[] { new Ctl.Parameter { name = c.param } } });
            }
            var wrapper = ScriptableObject.CreateInstance<VRCExpressionsMenu>();
            wrapper.controls.Add(new Ctl { name = menuName, type = Ctl.ControlType.SubMenu, subMenu = menu });
            var prms = ScriptableObject.CreateInstance<VRCExpressionParameters>();
            prms.parameters = list.ToArray();
            foreach (var (o, n) in new (Object, string)[] { (menu, "_Menu"), (wrapper, "_MenuRoot"), (prms, "_Params") })
            {
                var p = folder + "/" + d.assetId + n + ".asset";
                AssetDatabase.DeleteAsset(p);
                AssetDatabase.CreateAsset(o, p);
            }
            return (menu, wrapper, prms);
        }

        /// Wires a prefab or scene instance to a backend using the given assets (no per-avatar copies).
        public static void Wire(FFHAssetSettings s, FFHAssetDefinition d, IFFHBackend backend, AnimatorController ctrl,
            VRCExpressionsMenu controls, VRCExpressionsMenu wrapper, VRCExpressionParameters prms, bool undo)
        {
            FFHBackends.Strip(s.gameObject, undo);
            backend.Apply(new FFHBuildData
            {
                settings = s, definition = d, controller = ctrl, controlsMenu = controls, wrapperMenu = wrapper, parameters = prms,
                menuName = string.IsNullOrWhiteSpace(s.menuName) ? d.displayName : s.menuName.Trim(),
                fit = s.transform.Find(FitName), bone = s.attachBone, customAttach = s.customAttach
            });
        }

        /// Per-avatar material, controller (with this avatar's defaults), menu and parameters, then backend wiring.
        public static void Generate(VRCAvatarDescriptor av, FFHAssetSettings s, FFHAssetDefinition d)
        {
            var backend = FFHBackends.Get(s.backend);
            if (backend == null)
            {
                EditorUtility.DisplayDialog(d.displayName, "Neither VRCFury nor Modular Avatar is installed.\nAdd one of them in the VRChat Creator Companion.", "OK");
                return;
            }
            EnsureControls(s, d);
            var dir = Folder(d) + "/Generated/" + Regex.Replace(av.name, @"[^\w\- ]", "_");
            Directory.CreateDirectory(dir);
            AssetDatabase.Refresh();

            var matPath = dir + "/" + d.assetId + ".mat";
            if (s.generatedMaterial == null || AssetDatabase.GetAssetPath(s.generatedMaterial) != matPath)
            {
                var mat = new Material(d.material);
                AssetDatabase.DeleteAsset(matPath);
                AssetDatabase.CreateAsset(mat, matPath);
                Undo.RecordObject(s, "Material");
                s.generatedMaterial = mat;
            }
            ApplyLook(s, d);

            var ctrlPath = dir + "/" + d.assetId + "_FX.controller";
            AssetDatabase.DeleteAsset(ctrlPath);
            AssetDatabase.CopyAsset(AssetDatabase.GetAssetPath(d.controller), ctrlPath);
            var ctrl = AssetDatabase.LoadAssetAtPath<AnimatorController>(ctrlPath);
            var ps = ctrl.parameters;
            foreach (var p in ps)
            {
                var c = d.controls.FirstOrDefault(x => x.param == p.name);
                if (c == null) continue;
                var v = State(s, c.id)?.defaultValue ?? c.defaultValue;
                p.defaultBool = v > 0.5f; p.defaultFloat = v;
            }
            ctrl.parameters = ps;
            foreach (var l in ctrl.layers)
            {
                var c = d.controls.FirstOrDefault(x => l.name.EndsWith(" " + x.label));
                if (c == null || !c.IsBool) continue;
                var v = State(s, c.id)?.defaultValue ?? c.defaultValue;
                var want = v > 0.5f ? "On" : "Off";
                var st = l.stateMachine.states.FirstOrDefault(x => x.state.name == want).state;
                if (st != null) l.stateMachine.defaultState = st;
            }
            EditorUtility.SetDirty(ctrl);

            var menuName = string.IsNullOrWhiteSpace(s.menuName) ? d.displayName : s.menuName.Trim();
            var (controls, wrapper, prms) = BuildMenu(d, s, dir, menuName);
            Wire(s, d, backend, ctrl, controls, wrapper, prms, true);

            AssetDatabase.SaveAssets();
            EditorUtility.SetDirty(s.gameObject);
            if (s.gameObject.scene.IsValid()) EditorSceneManager.MarkSceneDirty(s.gameObject.scene);
            Debug.Log($"[FoulFoxHacks] {d.displayName} applied to {av.name} with {backend.DisplayName} " +
                      $"({d.SyncedBits(c => State(s, c.id)?.enabled ?? true)} synced bits)");
        }
    }
}
