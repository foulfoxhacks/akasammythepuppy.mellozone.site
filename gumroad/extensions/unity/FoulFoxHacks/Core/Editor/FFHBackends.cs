using System.Collections.Generic;
using System.Linq;
using UnityEditor;
using UnityEditor.Animations;
using UnityEngine;
using VRC.SDK3.Avatars.ScriptableObjects;

namespace FoulFoxHacks.Assets.Editor
{
    /// Everything a backend needs to wire an asset into an avatar.
    public class FFHBuildData
    {
        public FFHAssetSettings settings;
        public FFHAssetDefinition definition;
        public AnimatorController controller;
        public VRCExpressionsMenu controlsMenu;   // the asset's own controls
        public VRCExpressionsMenu wrapperMenu;    // one submenu entry named menuName -> controlsMenu
        public VRCExpressionParameters parameters;
        public string menuName;
        public Transform fit;                     // object that follows the bone
        public HumanBodyBones bone;
        public Transform customAttach;
    }

    public interface IFFHBackend
    {
        FFHBackend Kind { get; }
        string DisplayName { get; }
        void Apply(FFHBuildData d);
    }

    public static class FFHBackends
    {
        static readonly List<IFFHBackend> all = new List<IFFHBackend>();
        public static IReadOnlyList<IFFHBackend> All => all;

        public static void Register(IFFHBackend b)
        {
            all.RemoveAll(x => x.Kind == b.Kind);
            all.Add(b);
        }

        public static IFFHBackend Get(FFHBackend kind)
        {
            if (kind == FFHBackend.Auto)
                return all.FirstOrDefault(b => b.Kind == FFHBackend.VRCFury) ?? all.FirstOrDefault();
            return all.FirstOrDefault(b => b.Kind == kind);
        }

        public static bool IsBackendComponent(Component c)
        {
            if (c == null) return false;
            var n = c.GetType().FullName ?? "";
            return n == "VF.Model.VRCFury" || n.StartsWith("nadena.dev.modular_avatar.");
        }

        /// Removes any VRCFury / Modular Avatar components from the asset root and its fit object.
        public static void Strip(GameObject root, bool undo = true)
        {
            foreach (var t in root.GetComponentsInChildren<Transform>(true))
            foreach (var c in t.GetComponents<Component>().Where(IsBackendComponent).ToArray())
            {
                if (undo) Undo.DestroyObjectImmediate(c); else Object.DestroyImmediate(c, true);
            }
        }
    }
}
