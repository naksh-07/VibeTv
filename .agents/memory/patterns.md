# Design Patterns & Idioms — LiteIPTV

## 1. Android TV D-Pad Remote Handling
- **Full Screen Focus Trap**: When playing video, the root view captures `onKeyDown(keyCode, event)`.
- `KEYCODE_DPAD_UP`: Switch to Previous Channel in list, trigger 3-second `ChannelBannerOverlay`.
- `KEYCODE_DPAD_DOWN`: Switch to Next Channel in list, trigger 3-second `ChannelBannerOverlay`.
- `KEYCODE_DPAD_CENTER` / `KEYCODE_ENTER`: Toggle translucent Channel Drawer on the left side of screen.
- `KEYCODE_BACK`: If Channel Drawer is visible, dismiss drawer. If drawer is closed, prompt double-back exit ("Press Back again to exit") with a 2-second timeout window.

## 2. Low-Overhead Surface Rendering
- Use `androidx.media3.ui.PlayerView` configured with `surface_type = "surface_view"` (hardware overlay plane) rather than `texture_view` (which copies frames to OpenGL ES texture and burns GPU RAM and CPU cycles).
- Set `use_controller = "false"` to prevent default heavy ExoPlayer controller view inflation; custom lean banner overlay is inflated once and toggled via visibility.
