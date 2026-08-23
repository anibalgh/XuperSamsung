# Device Parameter Mapping — Tizen vs Android APK

## Background

The APK original sends hardware identity parameters in `TerminalAuthBean` to the portal backend
during phase 1 of the login flow. This document records the mapping decisions made for Xuper
Samsung running as a Tizen Web Widget on Samsung Smart TVs.

---

## Parameter Table

| APK Field       | Android Source                                 | Tizen Source                                  | Decision                                       |
|-----------------|------------------------------------------------|-----------------------------------------------|------------------------------------------------|
| `authVersion`   | Hardcoded `"1.0"` in TerminalAuthBean          | Same                                          | Hardcoded `"1.0"` ✅                            |
| `deviceId`      | `TelephonyManager.getDeviceId()` / ANDROID_ID  | `webapis.productinfo.getDuid()`               | Use Tizen DUID (unique per device) ✅           |
| `mac`           | `WifiManager.getConnectionInfo().getMacAddress()` | `tizen.org/privilege/network.get` (restricted) | Synthetic — derived from DUID hash ⚠️           |
| `sn`            | `Build.getSerial()` / `SystemProperties.get()`  | No direct Tizen equivalent                    | Synthetic — derived from DUID hash ⚠️           |
| `platform`      | `"android"` or determined at runtime            | Fixed string                                  | `"tizen"` ✅                                    |
| `appVersion`    | `BuildConfig.VERSION_NAME`                     | `APP_CONFIG.version`                          | Taken from `APP_CONFIG.version` ✅              |

---

## Privacy Decisions

### `mac` — Synthetic MAC address

**Why not use the real MAC?**

Under Tizen OS, reading the real network MAC address requires declaring:
```xml
<tizen:privilege name="http://tizen.org/privilege/network.get"/>
```
Even with this privilege granted, Samsung's platform may reject the call
for unsigned or partner-only apps. In addition, exposing the user's real
hardware MAC to a remote server presents an unnecessary privacy risk.

**Synthetic MAC generation:**
```
MAC = 02:00:XX:XX:XX:XX
XX values = FNV-1a hash of (DUID + "mac") truncated to 4 octets
```
- The `02:` prefix is the IANA-defined locally administered unicast range,
  making it impossible to confuse with a factory-assigned hardware address.
- The same DUID always produces the same MAC (deterministic, reproducible).
- The server receives a consistent device identifier without accessing real hardware.

---

### `sn` — Synthetic serial number

**Why not use the real SN?**

Tizen does not expose a reliable `Build.getSerial()`-equivalent API for web apps.
Accessing the physical product serial number via `webapis.productinfo` returns model
information, not a unique serial, and is subject to privilege restrictions.

**Synthetic SN generation:**
```
SN = "XUPER-" + FNV-1a hash of (DUID + "sn")
```
- The `XUPER-` prefix explicitly marks this as an app-generated synthetic value.
- The same DUID always produces the same SN (deterministic).

---

### `deviceId` — Tizen DUID

The Samsung `DUID` (Device Unique IDentifier) is the standard cross-app persistent
device identifier on Tizen Smart TVs. It is:
- Provided by `webapis.productinfo.getDuid()` without elevated privileges.
- Persistent across reboots and app updates.
- Unique per device.

This is the closest equivalent to Android's `ANDROID_ID` and is considered safe to use
as a device identity parameter.

---

## TerminalAuthBean — Example Payload

```json
{
  "authVersion": "1.0",
  "deviceId":   "DUID:A1B2C3D4E5F6G7H8I9",
  "mac":        "02:00:AB:CD:EF:01",
  "sn":         "XUPER-1234ABCD",
  "platform":   "tizen",
  "appVersion": "0.2.0"
}
```

---

## CORS Considerations

| Environment           | cc_info Access      | Portal API Access     |
|-----------------------|---------------------|-----------------------|
| Tizen Widget (device) | ✅ No CORS           | ✅ No CORS             |
| PC Web Simulator      | ❌ CORS blocked      | ❌ CORS blocked         |
| Tizen Studio Preview  | ❌ CORS may apply    | ❌ May apply            |

In the PC simulator, `PortalResolver` will always fall back to the static
`PORTAL_CONFIG.API_BASE_URL` (if configured) or the TTL cache. CORS errors
are caught, logged, and handled gracefully without browser security bypass.

---

## References

- [`src/device/DeviceManager.js`](../src/device/DeviceManager.js) — implementation of all accessors
- [`src/api/PortalResolver.js`](../src/api/PortalResolver.js) — dynamic portal configuration
- [`src/api/PortalClient.js`](../src/api/PortalClient.js) — TerminalAuthBean + LoginBean construction
- [`docs/AUTH_PROTOCOL.md`](./AUTH_PROTOCOL.md) — full protocol discovery from APK
