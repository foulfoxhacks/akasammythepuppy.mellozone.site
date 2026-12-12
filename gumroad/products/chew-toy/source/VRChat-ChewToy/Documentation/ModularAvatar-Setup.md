# Modular Avatar setup

Requires Modular Avatar (tested with 1.19.5; install from the VRChat Creator Companion: add the
`vpm.nadena.dev` repository, then add *Modular Avatar*). VRCFury is **not** needed.

1. Drag `Prefabs/ChewToy_ModularAvatar.prefab` onto your avatar (root or Head bone).
2. Move/rotate/scale the `ChewToy_ModularAvatar` object so the bone sits in the mouth.
3. Upload. That's it.

## Components on the root object

| Component | Setting | Does |
|---|---|---|
| **MA Bone Proxy** | Target: Head · *Keep World Pose* | Moves the toy under the Head bone at build time, keeping your placement. |
| **MA Merge Animator** | `ChewToy_FX` · FX · Relative paths · Match WD | Adds the 4 chew-toy layers to your FX controller. |
| **MA Parameters** | 4 parameters | Declares `ChewToy/Toy`, `ChewToy/Chew`, `ChewToy/Squeak`, `ChewToy/Volume` (synced, defaults & saved flags preset). |
| **MA Menu Installer** | `ChewToy_RootMenu` | Adds the *Chew Toy* submenu to your main menu. |
| **MA Bone Proxy** ×4 (on `HandAnchor_*`) | Wrist / middle-finger knuckle bones · *At Root* | Palm anchors for grabbing. If your rig has no finger bones, set the two *Knuckle* proxies to the Hand bone. |

Your original FX controller, menu and parameter assets are not modified – MA works on a build copy.

## Optional settings

* **Install into a different submenu:** on *MA Menu Installer*, click *Select Menu* and pick the target menu.
* **Jaw attachment:** on *MA Bone Proxy* set the target to your Jaw bone (only useful if your base animates the jaw).
* **Avoid name clashes:** in *MA Parameters* you can *Remap* any parameter to another name, or tick
  *Internal* to make MA give it a unique name automatically.

## Testing in the editor

Play mode with Gesture Manager or Av3Emulator applies MA automatically; the *Chew Toy* submenu
appears in the emulated radial menu.
