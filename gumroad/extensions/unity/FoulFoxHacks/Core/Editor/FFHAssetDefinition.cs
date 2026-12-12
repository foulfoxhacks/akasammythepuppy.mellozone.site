using System;
using System.Collections.Generic;
using UnityEditor.Animations;
using UnityEngine;

namespace FoulFoxHacks.Assets.Editor
{
    public enum FFHFitMode { HeadRing, NeckPendant }
    public enum FFHControlKind { ObjectToggle, ScaleRadial, MaterialRadial, MaterialToggle }

    [Serializable]
    public class FFHControlDef
    {
        public string id;            // stable id, e.g. "On"
        public string label;         // menu label
        public FFHControlKind kind;
        public string param;         // animator parameter
        public string[] paths;       // objects (relative to the asset root) this control drives
        public string property;      // material property for Material* kinds
        public float min, max = 1;   // value at 0% / 100% for radials (scale or property value)
        public float defaultValue;   // 0..1 for radials, 0/1 for toggles
        public bool required;        // always in the menu
        public bool IsBool => kind == FFHControlKind.ObjectToggle || kind == FFHControlKind.MaterialToggle;
    }

    /// Describes one sellable asset. The config window and generator are fully driven by this.
    [CreateAssetMenu(menuName = "FoulFoxHacks/Asset Definition")]
    public class FFHAssetDefinition : ScriptableObject
    {
        public string assetId = "Asset";
        public string displayName = "Asset";
        public string credit = "by Sammy";
        public string followText = "Follow My Developer Projects: FoulFoxHacks";
        public string url = "https://foulfoxhacks.dev";
        public string version = "1.0.0";

        public GameObject prefab;                 // backend-free prefab (has FFHAssetSettings)
        public AnimatorController controller;
        public Material material;

        public FFHFitMode fitMode;
        public HumanBodyBones defaultBone = HumanBodyBones.Head;
        public float ringRadius = 0.1f;           // HeadRing: stem radius; NeckPendant: cord half-width at the neck
        public float frontDepth = 0.1f;           // NeckPendant: how far in front of the neck the charm hangs (model units)
        public string cordPath = "";              // NeckPendant: SkinnedMeshRenderer with fit blendshapes
        public string charmPivotPath = "";        // NeckPendant: moved with the Drop slider
        public float dropLongerMeters = 0.10f, dropShorterMeters = 0.06f;

        public List<FFHControlDef> controls = new List<FFHControlDef>();
        public int SyncedBits(Func<FFHControlDef, bool> enabled)
        {
            var b = 0;
            foreach (var c in controls) if (c.required || enabled(c)) b += c.IsBool ? 1 : 8;
            return b;
        }
    }
}
