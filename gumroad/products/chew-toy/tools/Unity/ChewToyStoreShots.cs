// Store renders for the Gumroad listing. Run in a project that has the chew toy on an avatar.
// Opens the scene, never saves it. Output: CHEWTOY_OUT/store_*.png (1600x1600, plain backdrop, no text).
using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;

public static class ChewToyStoreShots
{
    const int Size = 1600;
    static string Out => Environment.GetEnvironmentVariable("CHEWTOY_OUT") ?? Path.GetTempPath();

    public static void Run()
    {
        try { Shoot(); EditorApplication.Exit(0); }
        catch (Exception e) { Debug.LogError("[StoreShots] " + e); EditorApplication.Exit(1); }
    }

    static void Shoot()
    {
        EditorSceneManager.OpenScene(Environment.GetEnvironmentVariable("CHEWTOY_SCENE") ?? "Assets/MasculineCanine/Canine.unity");
        var toyRoot = UnityEngine.Object.FindObjectsOfType<Transform>(true).First(t => t.name.StartsWith("ChewToy_") && t.Find("Toy"));
        var toy = toyRoot.Find("Toy");
        var anim = toyRoot.GetComponentInParent<Animator>();
        var root = anim.transform;
        foreach (var c in toy.GetComponents<Behaviour>().Where(c => c.GetType().Name.Contains("Constraint"))) c.enabled = false;

        // 1) the toy alone, far away from the avatar
        var solo = UnityEngine.Object.Instantiate(toy.Find("ChewPivot").gameObject);
        solo.transform.position = new Vector3(50, 0, 0); solo.transform.rotation = Quaternion.identity; solo.transform.localScale = Vector3.one;
        var b = Bounds(solo);
        Shot("store_1_hero", b.center, new Vector3(0.55f, 0.45f, -1f), b.extents.magnitude * 4.6f, new Color(0.86f, 0.86f, 0.84f));
        Shot("store_2_front", b.center, new Vector3(0, 0.05f, -1f), b.extents.magnitude * 4.4f, new Color(0.86f, 0.86f, 0.84f));
        Shot("store_3_top", b.center, new Vector3(0.15f, 1f, -0.35f), b.extents.magnitude * 4.4f, new Color(0.86f, 0.86f, 0.84f));
        UnityEngine.Object.DestroyImmediate(solo);

        // 2) in the mouth
        var head = anim.GetBoneTransform(HumanBodyBones.Head);
        var mouthTarget = Vector3.Lerp(toy.position, head.position, 0.25f);
        Shot("store_4_mouth", mouthTarget, root.forward + root.right * 0.75f + Vector3.up * 0.1f, 0.62f, new Color(0.30f, 0.32f, 0.35f));
        Shot("store_5_mouth_front", mouthTarget, root.forward + Vector3.up * 0.05f, 0.6f, new Color(0.30f, 0.32f, 0.35f));

        // 3) held in a right-hand fist: grip fitted at rest, then curl the fingers
        ChewToy.ChewToyGripFitter.GripPose(anim, true, toy.lossyScale.x, out var gPos, out var gRot);
        var hand = anim.GetBoneTransform(HumanBodyBones.RightHand);
        var lp = hand.InverseTransformPoint(gPos); var lr = Quaternion.Inverse(hand.rotation) * gRot;
        var hph = new HumanPoseHandler(anim.avatar, root);
        var pose = new HumanPose(); hph.GetHumanPose(ref pose);
        for (int i = 0; i < HumanTrait.MuscleCount; i++)
        {
            var n = HumanTrait.MuscleName[i];
            if (n.StartsWith("RightHand.") && n.Contains("Stretched")) pose.muscles[i] = -1f;
        }
        var keepPos = root.position; var keepRot = root.rotation;
        hph.SetHumanPose(ref pose);
        root.SetPositionAndRotation(keepPos, keepRot);
        toy.SetPositionAndRotation(hand.TransformPoint(lp), hand.rotation * lr);
        var target = Vector3.Lerp(toy.position, hand.position, 0.3f);
        Shot("store_6_held", target, root.forward + root.right * 0.5f + Vector3.up * 0.1f, 0.5f, new Color(0.30f, 0.32f, 0.35f));
        Shot("store_7_held_low", target, root.forward * 0.8f + root.right * 0.6f - Vector3.up * 0.5f, 0.5f, new Color(0.30f, 0.32f, 0.35f));
        Debug.Log("[StoreShots] done -> " + Out);
    }

    static Bounds Bounds(GameObject g)
    {
        var rs = g.GetComponentsInChildren<Renderer>();
        var b = rs[0].bounds; foreach (var r in rs) b.Encapsulate(r.bounds); return b;
    }

    static void Shot(string name, Vector3 target, Vector3 dir, float dist, Color bg)
    {
        var lights = new[] { (dir: new Vector3(-0.5f, -0.8f, 0.6f), i: 1.05f, c: new Color(1f, 0.97f, 0.92f)),
                             (dir: new Vector3(0.8f, -0.2f, 0.3f), i: 0.45f, c: new Color(0.9f, 0.94f, 1f)),
                             (dir: new Vector3(0.1f, -0.3f, -1f), i: 0.35f, c: Color.white) };
        var camGo = new GameObject("tmpCam"); var cam = camGo.AddComponent<Camera>();
        camGo.transform.position = target + dir.normalized * dist; camGo.transform.LookAt(target);
        var gos = lights.Select(l =>
        {
            var go = new GameObject("tmpLight"); var li = go.AddComponent<Light>();
            li.type = LightType.Directional; li.intensity = l.i; li.color = l.c; li.shadows = LightShadows.Soft;
            go.transform.rotation = Quaternion.LookRotation(camGo.transform.TransformDirection(l.dir)); return go;
        }).ToList();
        var oldAmb = RenderSettings.ambientLight; var oldMode = RenderSettings.ambientMode;
        RenderSettings.ambientMode = UnityEngine.Rendering.AmbientMode.Flat; RenderSettings.ambientLight = new Color(0.42f, 0.42f, 0.44f);
        cam.clearFlags = CameraClearFlags.SolidColor; cam.backgroundColor = bg;
        cam.fieldOfView = 24; cam.nearClipPlane = 0.005f;
        var rt = new RenderTexture(Size, Size, 24) { antiAliasing = 8 }; cam.targetTexture = rt;
        cam.Render();
        RenderTexture.active = rt;
        var tex = new Texture2D(Size, Size, TextureFormat.RGB24, false);
        tex.ReadPixels(new Rect(0, 0, Size, Size), 0, 0); tex.Apply();
        File.WriteAllBytes(Path.Combine(Out, name + ".png"), tex.EncodeToPNG());
        RenderTexture.active = null; cam.targetTexture = null; rt.Release();
        RenderSettings.ambientLight = oldAmb; RenderSettings.ambientMode = oldMode;
        UnityEngine.Object.DestroyImmediate(camGo); foreach (var g in gos) UnityEngine.Object.DestroyImmediate(g);
    }
}
