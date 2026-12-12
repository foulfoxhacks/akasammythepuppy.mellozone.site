# VRCFury setup

Requires VRCFury (install from the VRChat Creator Companion). Modular Avatar is **not** needed.

1. Drag `Prefabs/ChewToy_VRCFury.prefab` onto your avatar (root or Head bone).
2. Move/rotate/scale the `ChewToy_VRCFury` object so the bone sits in the mouth.
3. Upload. That's it.

## What the prefab does at build time

The root object carries two VRCFury components:

| Component | Does |
|---|---|
| **Full Controller** | Merges `Animator/ChewToy_FX.controller` into your FX layer, appends `Menus/ChewToy_RootMenu` (→ *Chew Toy* submenu) to your menu and adds `Menus/ChewToy_Parameters`. Parameters are automatically renamed by VRCFury so they can never clash with yours; saved values still persist. |
| **Armature Link** | Re-parents the toy under the **Head** bone, keeping the position you set (Align = off). |
| **Armature Link** ×4 (on `HandAnchor_*`) | Snap the palm anchors onto your wrist and middle-finger knuckle bones (falls back to the hand bone if your rig has no finger bones). Used for grabbing. |

Your FX controller, menu and parameters assets are never modified – VRCFury works on a copy during upload.

## Optional: attach to the Jaw instead

On the *Armature Link* component, change **Link To ▸ Bone** from `Head` to `Jaw`.
Only do this if your base has a Jaw bone mapped in its humanoid rig and actually animates it
(otherwise the toy behaves exactly the same as with Head).

## Optional: keep parameter names global

If you want to drive the toy from another system (e.g. OSC), add `ChewToy/Toy`, `ChewToy/Chew`,
`ChewToy/Squeak`, `ChewToy/Volume` under *Full Controller ▸ Global Parameters*.

## Testing in the editor

Enter Play mode with Gesture Manager or Av3Emulator: VRCFury builds a test copy, and the
*Chew Toy* submenu appears in the emulator's radial menu.
