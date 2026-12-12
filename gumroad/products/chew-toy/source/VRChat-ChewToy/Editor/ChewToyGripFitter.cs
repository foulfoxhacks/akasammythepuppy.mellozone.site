// VRChat Chew Toy – grip fitter (editor only; never uploaded).
// Works out where a fist holds the toy on THIS avatar's hands and writes it into the Toy's
// VRC Parent Constraint offsets (sources 1-4), using the SDK's own "Activate" so the maths is VRChat's. Runs automatically at upload (only if the offsets are
// still at their defaults) and from Tools ▸ Chew Toy ▸ Fit Grip To Selected Avatar (always).
using System.Linq;
using UnityEditor;
using UnityEngine;
using VRC.SDK3.Avatars.Components;
using VRC.SDKBase.Editor.BuildPipeline;

namespace ChewToy
{
    public static class ChewToyGripFitter
    {
        static readonly string[] Anchors = { "HandAnchor_L_Wrist", "HandAnchor_L_Knuckle", "HandAnchor_R_Wrist", "HandAnchor_R_Knuckle" };

        [MenuItem("Tools/Chew Toy/Fit Grip To Selected Avatar")]
        static void FitSelected()
        {
            var desc = Selection.activeGameObject ? Selection.activeGameObject.GetComponentInParent<VRCAvatarDescriptor>() : null;
            if (desc == null) { EditorUtility.DisplayDialog("Chew Toy", "Select your avatar (or anything inside it) first.", "OK"); return; }
            int n = Fit(desc.gameObject, onlyIfDefault: false);
            Debug.Log("[ChewToy] Fitted the grip of " + n + " chew toy(s) on " + desc.name);
        }

        /// Returns the number of chew toys fitted.
        public static int Fit(GameObject avatar, bool onlyIfDefault)
        {
            var anim = avatar.GetComponent<Animator>();
            if (anim == null || !anim.isHuman) return 0;
            int fitted = 0;
            foreach (var toy in avatar.GetComponentsInChildren<Transform>(true).Where(t => t.name == "Toy" && t.parent && t.parent.Find(Anchors[0])))
            {
                var con = toy.GetComponents<Component>().FirstOrDefault(c => c && c.GetType().Name == "VRCParentConstraint");
                if (con == null) continue;
                var so = new SerializedObject(con);
                if (onlyIfDefault && Enumerable.Range(1, 4).Any(i => !IsZero(so, i))) continue;   // user tuned it: keep
                var activate = con.GetType().GetMethod("ActivateConstraint");
                if (activate == null) { Debug.LogWarning("[ChewToy] This VRChat SDK has no ActivateConstraint; grip not fitted."); continue; }

                // remember everything we touch
                var toyPose = (toy.position, toy.rotation);
                var anchors = Anchors.Select(a => toy.parent.Find(a)).ToArray();
                var anchorTRS = anchors.Select(a => (a.localPosition, a.localRotation, a.localScale)).ToArray();
                var saved = Enumerable.Range(0, 5).Select(i => (W(so, i).floatValue, P(so, i).vector3Value, Rr(so, i).vector3Value)).ToArray();
                var result = saved.Select(s => (s.Item2, s.Item3)).ToArray();
                bool okAny = false;
                try
                {
                    // put the anchors where they will be at upload: exactly on the hand bones
                    var bones = new[] { HumanBodyBones.LeftHand, HumanBodyBones.LeftMiddleProximal, HumanBodyBones.RightHand, HumanBodyBones.RightMiddleProximal };
                    for (int i = 0; i < 4; i++)
                    {
                        var b = anim.GetBoneTransform(bones[i]) ?? anim.GetBoneTransform(i < 2 ? HumanBodyBones.LeftHand : HumanBodyBones.RightHand);
                        anchors[i].SetPositionAndRotation(b.position, b.rotation);
                        var ps = anchors[i].parent.lossyScale;
                        anchors[i].localScale = new Vector3(b.lossyScale.x / ps.x, b.lossyScale.y / ps.y, b.lossyScale.z / ps.z);
                    }
                    for (int side = 0; side < 2; side++)
                    {
                        if (!GripPose(anim, side == 1, toy.lossyScale.x, out var pos, out var rot)) continue;
                        // same weights the Hold pose animation uses (hand bone = 1), toy at the grip, then the SDK's "Activate"
                        for (int i = 0; i < 5; i++) W(so, i).floatValue = i == 1 + side * 2 ? 1f : 0f;   // hand bone only
                        so.ApplyModifiedPropertiesWithoutUndo();
                        toy.SetPositionAndRotation(pos, rot);
                        activate.Invoke(con, null);
                        so.Update();
                        foreach (var i in new[] { 1 + side * 2, 2 + side * 2 }) result[i] = (P(so, i).vector3Value, Rr(so, i).vector3Value);
                        okAny = true;
                    }
                }
                finally
                {   // restore pose, anchors, weights and the mouth source; keep the new hand offsets
                    toy.SetPositionAndRotation(toyPose.position, toyPose.rotation);
                    for (int i = 0; i < 4; i++) { anchors[i].localPosition = anchorTRS[i].Item1; anchors[i].localRotation = anchorTRS[i].Item2; anchors[i].localScale = anchorTRS[i].Item3; }
                    so.Update();
                    for (int i = 0; i < 5; i++)
                    {
                        W(so, i).floatValue = saved[i].Item1;
                        P(so, i).vector3Value = i == 0 ? saved[0].Item2 : result[i].Item1;
                        Rr(so, i).vector3Value = i == 0 ? saved[0].Item3 : result[i].Item2;
                    }
                    so.FindProperty("IsActive").boolValue = true;
                    so.FindProperty("Locked").boolValue = true;
                    so.ApplyModifiedPropertiesWithoutUndo();
                }
                if (okAny) fitted++;
            }
            return fitted;
        }

        /// The toy's world pose when held in a fist: in the hollow of the fist (palm side, just under the
        /// knuckles), long axis along the knuckle line, flat faces toward palm / fingers.
        public static bool GripPose(Animator anim, bool right, float toyScale, out Vector3 pos, out Quaternion rot)
        {
            pos = Vector3.zero; rot = Quaternion.identity;
            HumanBodyBones B(HumanBodyBones l, HumanBodyBones r) => right ? r : l;
            var wrist = anim.GetBoneTransform(B(HumanBodyBones.LeftHand, HumanBodyBones.RightHand));
            var mid = anim.GetBoneTransform(B(HumanBodyBones.LeftMiddleProximal, HumanBodyBones.RightMiddleProximal));
            var idx = anim.GetBoneTransform(B(HumanBodyBones.LeftIndexProximal, HumanBodyBones.RightIndexProximal));
            var pinky = anim.GetBoneTransform(B(HumanBodyBones.LeftLittleProximal, HumanBodyBones.RightLittleProximal))
                        ?? anim.GetBoneTransform(B(HumanBodyBones.LeftRingProximal, HumanBodyBones.RightRingProximal));
            if (wrist == null) return false;
            var lower = anim.GetBoneTransform(B(HumanBodyBones.LeftLowerArm, HumanBodyBones.RightLowerArm));
            Vector3 knuckles = mid ? mid.position : wrist.position + (wrist.position - lower.position).normalized * 0.08f;
            Vector3 along = knuckles - wrist.position;                   // wrist -> fingers
            float palm = along.magnitude;
            along /= palm;
            Vector3 across = idx && pinky ? idx.position - pinky.position
                           : Vector3.Cross(along, avatarUp(anim)) * (right ? -1 : 1);
            across = Vector3.ProjectOnPlane(across, along).normalized;   // pinky -> index
            Vector3 palmOut = Vector3.Cross(along, across) * (right ? 1 : -1);  // out of the palm
            pos = wrist.position + along * (palm * 0.9f) + palmOut * (palm * 0.35f + 0.018f * toyScale);
            rot = Quaternion.LookRotation(palmOut, Vector3.Cross(palmOut, across));  // X = across, Z = palmOut
            return true;
        }

        static Vector3 avatarUp(Animator a) => a.transform.up;

        static bool IsZero(SerializedObject so, int i) =>
            so.FindProperty($"Sources.source{i}.ParentPositionOffset").vector3Value == Vector3.zero &&
            so.FindProperty($"Sources.source{i}.ParentRotationOffset").vector3Value == Vector3.zero;

        static SerializedProperty W(SerializedObject so, int i) => so.FindProperty($"Sources.source{i}.Weight");
        static SerializedProperty P(SerializedObject so, int i) => so.FindProperty($"Sources.source{i}.ParentPositionOffset");
        static SerializedProperty Rr(SerializedObject so, int i) => so.FindProperty($"Sources.source{i}.ParentRotationOffset");
    }

    /// Fits the grip automatically on upload, before VRCFury (-10000) / Modular Avatar (-11000) run.
    public class ChewToyGripBuildHook : IVRCSDKPreprocessAvatarCallback
    {
        public int callbackOrder => -20000;
        public bool OnPreprocessAvatar(GameObject avatar)
        {
            int n = ChewToyGripFitter.Fit(avatar, onlyIfDefault: true);
            if (n > 0) Debug.Log("[ChewToy] Auto-fitted the hand grip of " + n + " chew toy(s).");
            return true;
        }
    }
}
