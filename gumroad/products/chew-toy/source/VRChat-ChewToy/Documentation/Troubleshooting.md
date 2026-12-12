# Troubleshooting

**The toy is not in the menu after upload**
* VRCFury prefab: check VRCFury is installed (`Tools ▸ VRCFury` exists). Missing-script icons on the
  prefab mean the framework is not installed – use the other prefab or install it.
* MA prefab: same check for Modular Avatar.
* Your menu may be full (8 controls). VRCFury/MA then create a *Next* page – look there.

**Out of parameter memory**
The toy needs 13 synced bits. Free some, or untick *Synced* for `ChewToy/Volume` in
`Menus/ChewToy_Parameters` (VRCFury) / *MA Parameters* (MA) – then only you hear volume changes.

**The toy floats in front of / inside the face**
Re-position the prefab root (not the children). Adjust in a T-pose and with the mouth slightly open.

**The toy doesn't follow the head**
VRCFury: make sure *Armature Link* targets *Head*. MA: make sure *Bone Proxy* targets *Head*.
Manual: the VRC Parent Constraint must have Head as its source and be *Active*.

**No squeak sound**
* The toy must be visible – the squeak is part of the toy.
* Raise *Squeak Volume* in the menu (0 % = silent).
* In VRChat, *Settings ▸ Audio ▸ Avatar* volume and the *Avatar Audio* safety setting must allow audio
  for the user who should hear it.
* Check `Toy/Squeak` is **inactive** in the prefab – it must be, the animation enables it.

**The squeak plays only once per press – I want it to repeat while held**
That's intended: release and press again. Every press plays one squeak.

**The toy stops my other animations / facial expressions**
The chew-toy layers only animate objects inside the prefab, never your avatar's bones or blendshapes,
and they use Write Defaults OFF with explicit clips. If an existing layer of yours breaks, your FX
controller probably mixes WD on/off: VRCFury fixes this automatically; with MA enable
*Match Avatar Write Defaults* (already on in the prefab).

**Pink / magenta toy on Quest**
Use the `*_Quest` materials (VRChat/Mobile/Standard Lite). The Standard shader is PC only.

**Build error "Missing script"**
You dragged in a prefab for a framework you don't have. Delete it and use the matching prefab.

**Both VRCFury and MA are installed**
Use only one of the two prefabs – never both on the same avatar.

**I can't grab the toy**
* The toy must be visible and *Grab Enabled* on.
* Make a **fist** (Gesture = Fist) *while touching* the toy. Other gestures don't grab.
* Grabbing only works with your own hands, and only you see the grab detection – this is intended.
* If your avatar has no hand contacts (very old SDK), update the VRChat SDK.

**The toy keeps grabbing when I make a fist near my face**
Your hand touched it. Turn *Grab Enabled* off in the menu when you don't want grabbing.

**The toy sits wrong in my hand**
* Select your avatar and run **Tools ▸ Chew Toy ▸ Fit Grip To Selected Avatar** to re-fit it to your hands.
* To fine-tune, select `Toy` and on its VRC Parent Constraint adjust the offsets of the **`HandAnchor_L_Wrist`** (left) or
  **`HandAnchor_R_Wrist`** (right) source Position/Rotation Offset. The automatic fit at upload keeps your values.
