using System.Linq;
using UnityEditor;
using UnityEngine;
using VRC.SDK3.Avatars.Components;

namespace FoulFoxHacks.Assets.Editor
{
    /// One branded config window for every FoulFoxHacks asset in the project.
    public class FFHAssetWindow : EditorWindow
    {
        VRCAvatarDescriptor avatar;
        int tab;
        Vector2 scroll;
        FFHBackend newBackend = FFHBackend.Auto;
        static bool fSetup = true, fFit = true, fLook = true, fMenu = true, fDefaults = true;

        [MenuItem("Tools/FoulFoxHacks/Custom Assets Config")]
        public static void Open() => GetWindow<FFHAssetWindow>("FoulFoxHacks Assets").minSize = new Vector2(400, 560);

        public static void OpenFor(FFHAssetSettings s)
        {
            Open();
            var w = GetWindow<FFHAssetWindow>();
            w.avatar = s.GetComponentInParent<VRCAvatarDescriptor>();
            var defs = FFHCore.Definitions();
            w.tab = Mathf.Max(0, defs.FindIndex(d => d.assetId == s.assetId));
        }

        void OnEnable() => OnSelectionChange();
        void OnSelectionChange()
        {
            var go = Selection.activeGameObject;
            if (go == null) return;
            var d = go.GetComponentInParent<VRCAvatarDescriptor>();
            if (d != null) { avatar = d; Repaint(); }
        }

        // ------------------------------------------------------------ branding
        static GUIStyle sTitle, sSub, sLink, sVer;
        public static void Header(FFHAssetDefinition d)
        {
            if (sTitle == null)
            {
                sTitle = new GUIStyle(EditorStyles.boldLabel) { fontSize = 22, alignment = TextAnchor.MiddleCenter };
                sTitle.normal.textColor = new Color(1f, 0.78f, 0.32f);
                sSub = new GUIStyle(EditorStyles.label) { fontSize = 12, alignment = TextAnchor.MiddleCenter, fontStyle = FontStyle.Italic };
                sSub.normal.textColor = new Color(0.85f, 0.75f, 1f);
                sLink = new GUIStyle(EditorStyles.linkLabel) { alignment = TextAnchor.MiddleCenter, wordWrap = true };
                sVer = new GUIStyle(EditorStyles.miniLabel) { alignment = TextAnchor.MiddleCenter };
            }
            var r = EditorGUILayout.BeginVertical();
            EditorGUI.DrawRect(new Rect(r.x - 4, r.y, r.width + 8, r.height), new Color(0.12f, 0.08f, 0.18f));
            EditorGUI.DrawRect(new Rect(r.x - 4, r.yMax - 3, r.width + 8, 3), new Color(1f, 0.71f, 0.29f));
            GUILayout.Space(8);
            GUILayout.Label("❦ " + (d != null ? d.displayName : "FoulFoxHacks Assets") + " ❦", sTitle);
            GUILayout.Label(d != null ? d.credit : "by Sammy", sSub);
            GUILayout.Space(2);
            if (GUILayout.Button(d != null ? d.followText : "Follow My Developer Projects: FoulFoxHacks", sLink) && d != null) Application.OpenURL(d.url);
            EditorGUIUtility.AddCursorRect(GUILayoutUtility.GetLastRect(), MouseCursor.Link);
            if (d != null) GUILayout.Label("v" + d.version, sVer);
            GUILayout.Space(8);
            EditorGUILayout.EndVertical();
            GUILayout.Space(6);
        }

        // ------------------------------------------------------------ UI
        void OnGUI()
        {
            var defs = FFHCore.Definitions();
            var d = defs.Count > 0 ? defs[Mathf.Clamp(tab, 0, defs.Count - 1)] : null;
            Header(d);
            if (defs.Count == 0) { EditorGUILayout.HelpBox("No FoulFoxHacks assets found in this project.", MessageType.Warning); return; }
            if (defs.Count > 1) tab = GUILayout.Toolbar(tab, defs.Select(x => x.displayName).ToArray(), GUILayout.Height(26));
            d = defs[Mathf.Clamp(tab, 0, defs.Count - 1)];

            if (FFHBackends.All.Count == 0)
                EditorGUILayout.HelpBox("Install VRCFury or Modular Avatar from the VRChat Creator Companion to use this asset.", MessageType.Error);

            scroll = EditorGUILayout.BeginScrollView(scroll);
            avatar = (VRCAvatarDescriptor)EditorGUILayout.ObjectField("Avatar", avatar, typeof(VRCAvatarDescriptor), true);
            if (avatar == null)
            {
                EditorGUILayout.HelpBox("Select your avatar in the Hierarchy (the object with the VRC Avatar Descriptor).", MessageType.Info);
                EditorGUILayout.EndScrollView(); return;
            }

            var s = FFHCore.Find(avatar, d.assetId);
            if (s == null)
            {
                newBackend = BackendPopup("Install With", newBackend);
                GUILayout.Space(6);
                using (new EditorGUI.DisabledScope(FFHBackends.All.Count == 0))
                    if (GUILayout.Button("Add " + d.displayName + " to " + avatar.name, GUILayout.Height(36)))
                        Selection.activeGameObject = FFHCore.Add(avatar, d, newBackend).gameObject;
                EditorGUILayout.EndScrollView(); return;
            }

            FFHCore.EnsureControls(s, d);
            var so = new SerializedObject(s); so.Update();
            EditorGUI.BeginChangeCheck();
            var regenerate = false;

            fSetup = Section("Setup", fSetup, () =>
            {
                var b = BackendPopup("Install With", s.backend);
                if (b != s.backend) { Undo.RecordObject(s, "Backend"); s.backend = b; so.Update(); regenerate = true; }
                var active = FFHBackends.Get(s.backend);
                EditorGUILayout.LabelField("Using", active != null ? active.DisplayName : "nothing installed", EditorStyles.miniLabel);
            });

            fFit = Section("Fit to Avatar", fFit, () =>
            {
                EditorGUILayout.BeginHorizontal();
                if (GUILayout.Button("Auto Fit", GUILayout.Height(26))) { so.ApplyModifiedProperties(); FFHCore.AutoFit(avatar, s, d); so.Update(); }
                if (GUILayout.Button("Reset Adjustments", GUILayout.Height(26)))
                {
                    Undo.RecordObject(s, "Reset");
                    s.offset = s.rotation = Vector3.zero; s.scale = 1; s.stretch = Vector3.one; s.neckSize = s.dropLength = 0;
                    so.Update(); FFHCore.ApplyFit(avatar, s, d);
                }
                EditorGUILayout.EndHorizontal();
                Prop(so, "attachBone", "Attach Bone");
                Prop(so, "customAttach", "Custom Attach (non-humanoid)");
                Prop(so, "offset", "Position Offset (m)");
                Prop(so, "rotation", "Rotation / Tilt (°)");
                Slider(so, "scale", "Overall Size", 0.25f, 3f);
                var st = so.FindProperty("stretch"); var v = st.vector3Value;
                v.x = EditorGUILayout.Slider("Width", v.x, 0.5f, 2f);
                v.z = EditorGUILayout.Slider("Depth", v.z, 0.5f, 2.5f);
                v.y = EditorGUILayout.Slider("Height", v.y, 0.25f, 3f);
                st.vector3Value = v;
                if (d.fitMode == FFHFitMode.NeckPendant)
                {
                    Slider(so, "neckSize", "Cord: Neck Size", -1, 1);
                    Slider(so, "dropLength", "Cord: Length", -1, 1);
                }
            });

            fLook = Section("Look", fLook, () =>
            {
                Prop(so, "tint", "Tint");
                Prop(so, "metallic", "Metallic");
                Prop(so, "smoothness", "Smoothness");
                Prop(so, "rainbowSpeed", "Rainbow Speed");
                var band = so.FindProperty("audioLinkBand");
                band.intValue = EditorGUILayout.Popup("AudioLink Band", band.intValue, new[] { "Bass", "Low Mid", "High Mid", "Treble" });
                Prop(so, "audioLinkStrength", "AudioLink Glow");
                Prop(so, "audioLinkSpread", "AudioLink Pulse Travel");
            });

            fMenu = Section("Radial Menu", fMenu, () =>
            {
                Prop(so, "menuName", "Menu Name");
                Prop(so, "saveSettings", "Remember Settings");
                var list = so.FindProperty("controls");
                for (int i = 0; i < list.arraySize; i++)
                {
                    var el = list.GetArrayElementAtIndex(i);
                    var c = d.controls.FirstOrDefault(x => x.id == el.FindPropertyRelative("id").stringValue);
                    if (c == null) continue;
                    using (new EditorGUI.DisabledScope(c.required))
                        el.FindPropertyRelative("enabled").boolValue = EditorGUILayout.Toggle(c.label + (c.required ? " (always)" : ""), c.required || el.FindPropertyRelative("enabled").boolValue);
                }
                EditorGUILayout.HelpBox("Synced memory: " + d.SyncedBits(c => FFHCore.State(s, c.id)?.enabled ?? true) + " bits", MessageType.None);
            });

            fDefaults = Section("Defaults (when avatar loads)", fDefaults, () =>
            {
                var list = so.FindProperty("controls");
                for (int i = 0; i < list.arraySize; i++)
                {
                    var el = list.GetArrayElementAtIndex(i);
                    var c = d.controls.FirstOrDefault(x => x.id == el.FindPropertyRelative("id").stringValue);
                    if (c == null) continue;
                    var dv = el.FindPropertyRelative("defaultValue");
                    if (c.IsBool) dv.floatValue = EditorGUILayout.Toggle(c.label, dv.floatValue > 0.5f) ? 1 : 0;
                    else
                    {
                        dv.floatValue = EditorGUILayout.Slider(c.label + " (%)", dv.floatValue * 100f, 0, 100) / 100f;
                        if (c.kind == FFHControlKind.ScaleRadial)
                            EditorGUILayout.LabelField(" ", "= " + Mathf.Lerp(c.min, c.max, dv.floatValue).ToString("0.00") + "x size", EditorStyles.miniLabel);
                    }
                }
            });

            if (EditorGUI.EndChangeCheck())
            {
                so.ApplyModifiedProperties();
                FFHCore.ApplyFit(avatar, s, d);
                FFHCore.ApplyLook(s, d);
            }
            if (regenerate) FFHCore.Generate(avatar, s, d);

            GUILayout.Space(8);
            GUI.backgroundColor = new Color(1f, 0.8f, 0.4f);
            if (GUILayout.Button("Apply Menu & Defaults", GUILayout.Height(34))) FFHCore.Generate(avatar, s, d);
            GUI.backgroundColor = Color.white;
            EditorGUILayout.HelpBox("Fit and Look update live. Press 'Apply Menu & Defaults' after changing the menu, defaults or install method.", MessageType.Info);
            if (GUILayout.Button("Select in Hierarchy")) Selection.activeGameObject = s.gameObject;
            GUI.backgroundColor = new Color(1f, 0.55f, 0.55f);
            if (GUILayout.Button("Remove " + d.displayName) &&
                EditorUtility.DisplayDialog(d.displayName, "Remove " + d.displayName + " from " + avatar.name + "?", "Remove", "Cancel"))
                Undo.DestroyObjectImmediate(s.gameObject);
            GUI.backgroundColor = Color.white;
            EditorGUILayout.EndScrollView();
        }

        static FFHBackend BackendPopup(string label, FFHBackend value)
        {
            var opts = new[] { FFHBackend.Auto }.Concat(FFHBackends.All.Select(b => b.Kind)).Distinct().ToList();
            if (!opts.Contains(value)) opts.Add(value);
            var names = opts.Select(o => o == FFHBackend.Auto ? "Auto (" + (FFHBackends.Get(FFHBackend.Auto)?.DisplayName ?? "none") + ")"
                                    : FFHBackends.Get(o)?.DisplayName ?? o + " (not installed)").ToArray();
            return opts[EditorGUILayout.Popup(label, opts.IndexOf(value), names)];
        }

        static bool Section(string title, bool open, System.Action body)
        {
            open = EditorGUILayout.BeginFoldoutHeaderGroup(open, title);
            if (open) { EditorGUI.indentLevel++; body(); EditorGUI.indentLevel--; GUILayout.Space(4); }
            EditorGUILayout.EndFoldoutHeaderGroup();
            return open;
        }
        static void Prop(SerializedObject so, string p, string label) => EditorGUILayout.PropertyField(so.FindProperty(p), new GUIContent(label));
        static void Slider(SerializedObject so, string p, string label, float a, float b)
        { var sp = so.FindProperty(p); sp.floatValue = EditorGUILayout.Slider(label, sp.floatValue, a, b); }
    }

    [CustomEditor(typeof(FFHAssetSettings))]
    class FFHAssetSettingsEditor : UnityEditor.Editor
    {
        public override void OnInspectorGUI()
        {
            var s = (FFHAssetSettings)target;
            FFHAssetWindow.Header(FFHCore.Definition(s.assetId));
            if (GUILayout.Button("Open Config Window", GUILayout.Height(32))) FFHAssetWindow.OpenFor(s);
            EditorGUILayout.HelpBox("Settings are edited in Tools > FoulFoxHacks > Custom Assets Config.", MessageType.None);
        }
    }
}
