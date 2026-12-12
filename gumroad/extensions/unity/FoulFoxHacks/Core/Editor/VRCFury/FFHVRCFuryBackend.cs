using com.vrcfury.api;
using UnityEditor;

namespace FoulFoxHacks.Assets.Editor
{
    [InitializeOnLoad]
    public class FFHVRCFuryBackend : IFFHBackend
    {
        static FFHVRCFuryBackend() => FFHBackends.Register(new FFHVRCFuryBackend());

        public FFHBackend Kind => FFHBackend.VRCFury;
        public string DisplayName => "VRCFury";

        public void Apply(FFHBuildData d)
        {
            var fc = FuryComponents.CreateFullController(d.settings.gameObject);
            fc.AddController(d.controller);
            fc.AddMenu(d.controlsMenu, d.menuName);
            fc.AddParams(d.parameters);
            var link = FuryComponents.CreateArmatureLink(d.fit.gameObject);
            if (d.customAttach != null) link.LinkTo(d.customAttach.gameObject); else link.LinkTo(d.bone);
            link.SetRecursive(false);
            link.SetAlign(false);
        }
    }
}
