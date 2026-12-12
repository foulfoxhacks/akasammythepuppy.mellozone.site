using System;
using System.Collections.Generic;
using UnityEngine;
using VRC.SDKBase;

namespace FoulFoxHacks.Assets
{
    public enum FFHBackend { Auto, VRCFury, ModularAvatar }

    [Serializable]
    public class FFHControlState
    {
        public string id;
        public bool enabled = true;
        public float defaultValue;
    }

    /// Per-avatar settings for one FoulFoxHacks asset. Editor-only: stripped at upload.
    [DisallowMultipleComponent]
    [AddComponentMenu("FoulFoxHacks/Custom Asset Settings")]
    public class FFHAssetSettings : MonoBehaviour, IEditorOnly
    {
        public string assetId;
        public FFHBackend backend = FFHBackend.Auto;

        // Fit
        public HumanBodyBones attachBone = HumanBodyBones.Head;
        public Transform customAttach;
        public Vector3 offset, rotation;
        public float scale = 1f;
        public Vector3 stretch = Vector3.one;
        public Vector3 fitCenter;
        public Vector3 fitSize = Vector3.one;
        [Range(-1, 1)] public float neckSize;     // pendant cord
        [Range(-1, 1)] public float dropLength;   // pendant cord

        // Look
        public Color tint = Color.white;
        [Range(0, 1)] public float metallic = 1f;
        [Range(0, 1)] public float smoothness = 1f;
        public float rainbowSpeed = 0.15f;
        [Range(0, 3)] public int audioLinkBand;
        [Range(0, 8)] public float audioLinkStrength = 3f;
        [Range(0, 64)] public float audioLinkSpread = 24f;

        // Menu
        public string menuName = "";
        public bool saveSettings = true;
        public List<FFHControlState> controls = new List<FFHControlState>();

        public Material generatedMaterial;
    }
}
