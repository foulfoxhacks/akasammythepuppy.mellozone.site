using System.Linq;
using nadena.dev.modular_avatar.core;
using UnityEditor;
using VRC.SDK3.Avatars.Components;
using VRC.SDK3.Avatars.ScriptableObjects;

namespace FoulFoxHacks.Assets.Editor
{
    [InitializeOnLoad]
    public class FFHModularAvatarBackend : IFFHBackend
    {
        static FFHModularAvatarBackend() => FFHBackends.Register(new FFHModularAvatarBackend());

        public FFHBackend Kind => FFHBackend.ModularAvatar;
        public string DisplayName => "Modular Avatar";

        public void Apply(FFHBuildData d)
        {
            var root = d.settings.gameObject;

            var merge = root.AddComponent<ModularAvatarMergeAnimator>();
            merge.animator = d.controller;
            merge.layerType = VRCAvatarDescriptor.AnimLayerType.FX;
            merge.pathMode = MergeAnimatorPathMode.Relative;
            merge.matchAvatarWriteDefaults = false;
            merge.deleteAttachedAnimator = true;

            var p = root.AddComponent<ModularAvatarParameters>();
            p.parameters = d.parameters.parameters.Select(x => new ParameterConfig
            {
                nameOrPrefix = x.name,
                syncType = x.valueType == VRCExpressionParameters.ValueType.Bool ? ParameterSyncType.Bool : ParameterSyncType.Float,
                defaultValue = x.defaultValue,
                hasExplicitDefaultValue = true,
                saved = x.saved,
            }).ToList();

            var menu = root.AddComponent<ModularAvatarMenuInstaller>();
            menu.menuToAppend = d.wrapperMenu;

            var proxy = d.fit.gameObject.AddComponent<ModularAvatarBoneProxy>();
            proxy.attachmentMode = BoneProxyAttachmentMode.AsChildKeepWorldPose;
            if (d.customAttach != null) proxy.target = d.customAttach;
            else proxy.boneReference = d.bone;
            EditorUtility.SetDirty(root);
        }
    }
}
