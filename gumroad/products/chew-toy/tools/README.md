# Chew Toy build tools (not shipped)

Regenerates everything in `../VRChat-ChewToy` from scratch.

| Step | Command |
|---|---|
| Textures, icons, squeak WAV | `python -I gen_textures_audio.py ../VRChat-ChewToy` |
| Model (.blend + .fbx) | `blender -b --factory-startup -P build_model.py -- <abs path>/VRChat-ChewToy` |
| Preview render | `blender -b ../VRChat-ChewToy/Models/Source/ChewToy.blend -P render_preview.py -- out.png` |
| Unity assets + .unitypackage | `bash build_unity.sh <scratch-unity-project> <VCC project>/Packages` |
| Integration test | `Unity -batchmode -quit -projectPath <scratch> -executeMethod ChewToyTest.Run` (needs a humanoid FBX in `Assets/_Test`) |

`build_unity.sh` copies the VRChat SDK + VRCFury from an existing VCC project into the scratch
project. To also build the Modular Avatar prefab, add `nadena.dev.modular-avatar` (and
`nadena.dev.ndmf`) to the scratch project's `Packages/` and rerun – the builder detects it automatically.
The test needs `Packages/com.vrcfury.temp/package.json` present in the scratch project.
