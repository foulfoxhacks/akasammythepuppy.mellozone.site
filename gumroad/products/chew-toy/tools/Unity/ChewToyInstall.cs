// Temporary installer (NOT shipped): adds the VRCFury chew toy to an avatar in a scene and saves it.
// Same placement rule as ChewToyProjectTest: eye + forward/up offsets scaled by avatar eye height.
using System;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using VRC.SDK3.Avatars.Components;

public static class ChewToyInstall
{
    public static void Run()
    {
        var scene = EditorSceneManager.OpenScene("Assets/MasculineCanine/Canine.unity", OpenSceneMode.Single);
        var desc = scene.GetRootGameObjects().SelectMany(g => g.GetComponentsInChildren<VRCAvatarDescriptor>(true))
            .First(d => d.name == "MasculineCanine");
        var root = desc.transform;
        if (root.GetComponentsInChildren<Transform>(true).Any(t => t.name.StartsWith("ChewToy_")))
        { Debug.Log("[ChewToyInstall] already installed, nothing to do"); return; }

        var eye = root.TransformPoint(desc.ViewPosition);
        float scale = Mathf.Max(0.3f, desc.ViewPosition.y / 1.5f);
        var mouth = eye + root.forward * 0.035f * scale + root.up * -0.075f * scale;

        var prefab = AssetDatabase.LoadAssetAtPath<GameObject>("Assets/VRChat-ChewToy/Prefabs/ChewToy_VRCFury.prefab");
        var toy = (GameObject)PrefabUtility.InstantiatePrefab(prefab, root);
        toy.transform.position = mouth;
        toy.transform.rotation = root.rotation;
        toy.transform.localScale = Vector3.one;
        Debug.Log("[ChewToyInstall] added " + toy.name + " under " + root.name + " localPos=" + toy.transform.localPosition.ToString("F3"));
        if (!EditorSceneManager.SaveScene(scene)) throw new Exception("scene save failed");
        Debug.Log("[ChewToyInstall] scene saved OK");
    }
}
