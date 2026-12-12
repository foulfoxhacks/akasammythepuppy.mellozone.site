# VRChat Chew Toy – Installation

A plush squeaky bone your avatar holds in its mouth, with an expression-menu toggle,
an idle chewing animation, a squeak button and a squeak-volume dial.

**Requirements:** Unity 2022.3 LTS · VRChat Avatars SDK 3.x · **one** of VRCFury *or* Modular Avatar
(you do not need both). A manual prefab is included for people who use neither.

## Quick start (5 steps)

1. **Import** `VRChat-ChewToy.unitypackage` (Assets ▸ Import Package ▸ Custom Package).
2. **Choose a prefab** in `Assets/VRChat-ChewToy/Prefabs/`:
   | You use… | Drag in |
   |---|---|
   | VRCFury | `ChewToy_VRCFury.prefab` – see [VRCFury-Setup.md](VRCFury-Setup.md) |
   | Modular Avatar | `ChewToy_ModularAvatar.prefab` – see [ModularAvatar-Setup.md](ModularAvatar-Setup.md) |
   | Neither | `ChewToy_Manual.prefab` – see *Manual install* below |
3. **Drag it onto your avatar** in the Hierarchy (onto the avatar root, or directly onto the Head bone).
4. **Position the toy in the mouth** – move/rotate/scale the prefab's root object
   (`ChewToy_…`) in the Scene view until the bone sits between the teeth.
   Tip: open the mouth with a blendshape (e.g. `vrc.v_aa`) temporarily to check the fit.
5. **Build & upload.** The menu, parameters and animator layers are added automatically.

You never need to touch your FX controller, expression menu or parameter list.

## What you get in game

`Chew Toy` submenu (in your main expression menu):

| Control | Type | Parameter | Default | Synced / saved |
|---|---|---|---|---|
| Toy Visibility | Toggle | `ChewToy/Toy` | Off | yes / yes |
| Chewing | Toggle | `ChewToy/Chew` | On | yes / yes |
| Squeak! | Button | `ChewToy/Squeak` | – | yes / no |
| Squeak Volume | Radial | `ChewToy/Volume` | 70 % | yes / yes |
| Grab Enabled | Toggle | `ChewToy/GrabEnabled` | On | **local only** / yes |

Hidden synced state: `ChewToy/HeldL`, `ChewToy/HeldR` (which hand holds the toy).
Total cost: **13 synced bits** (5 bools + 1 float). *Grab Enabled* costs nothing (not synced).

## Grabbing the toy

With the toy visible and **Grab Enabled** on:

1. Touch the toy with either hand and **make a fist** – it jumps into that hand.
2. **Open your hand** – it goes back into your mouth.

* Everyone sees it in your hand (the holding hand is synced).
* Only *your own* hands can grab it; other players can't take it.
* Chewing pauses while you hold it; **Squeak!** still works (squeeze it!).
* Hiding the toy or turning *Grab Enabled* off while holding it returns it to your mouth.
* Desktop: make a fist with the gesture key while your hand is near the toy, or just leave grabbing off.

How it works: two VRC Contact Receivers on the toy listen for your `HandL/FingerL` and
`HandR/FingerR` contacts; a VRC Parent Constraint on `Toy` switches between the mouth and your hand
bone. No physics, no scripts.

**Grip fitting:** where the toy sits in your fist is worked out from *your* avatar's hand bones
(in the hollow of the fist, long side along the knuckles) and written into the constraint's hand
offsets. This happens automatically at upload, and you can also run it any time from
**Tools ▸ Chew Toy ▸ Fit Grip To Selected Avatar**. The editor script (`Editor/ChewToyGripFitter.cs`)
is never uploaded.

**Adjusting the grip by hand:** select `Toy`, and on its **VRC Parent Constraint** change
the offsets of the **`HandAnchor_L_Wrist`** (left) or **`HandAnchor_R_Wrist`** (right) source *Position/Rotation Offset*. Once you've changed
them, the automatic fit at upload leaves them alone; the menu command always re-fits.

## Adjusting the fit

The prefab root is the **installation transform** – adjust its position, rotation and scale
freely. Don't move the children `Toy`, `ChewPivot`, `SquishPivot` – they are animated – or the
`HandAnchor_*` objects, which snap onto your hand bones at upload.

* **Head vs. Jaw:** the toy follows the **Head** bone by default. If your base has a Jaw bone
  and you want the toy to move when the mouth opens, see the Jaw section of your framework's setup doc.
* **Size:** the bone is 14 × 7.5 × 3.6 cm at scale 1. Most canine/protogen bases look right between 0.6 and 1.2.

## Customising the look

* **Colour tint:** select `Materials/ChewToy_Plush` and change *Albedo* colour – no texture editing needed.
  `ChewToy_Plush_PinkTint` is an example.
* **Other toy designs:** on `Toy/ChewPivot/SquishPivot/ChewToy_Mesh` change
  *Mesh Filter ▸ Mesh* to `ChewToy_Ring` or `ChewToy_NubBall` and the material to
  `ChewToy_Rubber` / `ChewToy_NubBall`. Their colours are pure material colours – just pick a new Albedo.
* **Quest / Android:** swap the material to the matching `*_Quest` material (VRChat/Mobile/Standard Lite).
  Note: avatar AudioSources work on Quest; the toy is 1 mesh, 1 material.

## Audio settings

On `Toy/Squeak`:
* **AudioSource ▸ Volume** is driven by the Squeak Volume dial (0–1).
* **VRC Spatial Audio Source ▸ Far** = hearing distance (default 8 m). **Gain** = loudness boost in dB (default 0).
* The sound is a one-shot (Loop off, Play On Awake on). Each button press plays it exactly once.

## Manual install (no VRCFury / Modular Avatar)

1. Drag `ChewToy_Manual.prefab` onto your **avatar root** (it must be a direct child named `ChewToy_Manual`).
2. On its **VRC Parent Constraint** add a source, drag your **Head** bone in, position the toy in the mouth,
   then press **Activate** (this stores the offset).
3. Copy the 6 layers and all parameters of `Animator/ChewToy_FX_Manual.controller` into your FX controller
   (Av3Manager's *Merge* tool does this in one click).
4. Add the parameters from the table above to your Expression Parameters, and add
5. *(Grabbing, optional)* On each `HandAnchor_*` object's VRC Parent Constraint add the matching bone
   (`L_Wrist` → Left Hand, `L_Knuckle` → Left Middle Proximal, same for R), zero the offsets and press **Activate**.
   Add the 3 extra parameters (`HeldL`, `HeldR` synced; `GrabEnabled` local only) and the *Grab Enabled* control.
   `Menus/ChewToy_Menu` as a SubMenu control in your Expressions Menu.

## Package contents

```
Models/ChewToy.fbx (+ Source/ChewToy.blend in the source download)
Textures/ BaseColor, Normal, MetallicSmoothness, Icons/
Audio/ChewToy_Squeak.wav      original procedural recording, free to use
Materials/  PC (Standard) and Quest (Mobile/Standard Lite) variants
Animations/ Toy_Show, Toy_Hide, Chewing_Idle, Chewing_Disabled, Squeak_Trigger, Squeak_Reset, Volume_Min/Max
Animator/   ChewToy_FX (for VRCFury/MA), ChewToy_FX_Manual
Menus/      ChewToy_RootMenu, ChewToy_Menu, ChewToy_Parameters
Prefabs/    ChewToy_VRCFury, ChewToy_ModularAvatar, ChewToy_Manual
```

Having problems? See [Troubleshooting.md](Troubleshooting.md).
