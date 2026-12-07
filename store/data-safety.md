# Data safety form — NexusGo

NexusGo does not run analytics, ads, or a backend that receives user data. Play still treats data that travels to another phone as collected.

Answer **Yes** to “Does your app collect or share any of the required user data types?” because other phones on the Wi-Fi receive it.

Answer **No** to “Is all of the user data collected by your app encrypted in transit?” The local link is signed against impersonation. It is not end-to-end encrypted.

Answer **No** to sharing with third parties. There is no server, so it is not processed ephemerally on a server.

For every type below:

- Collected: **Yes**
- Shared: **No**
- Processed ephemerally: **No**
- Purpose: **App functionality**
- Required: **Yes**, because the feature needs it
- User can request deletion: **Yes**, Settings → Erase, or uninstall. See https://nexusgo.me/privacy#deletion

| Type | What it is |
|---|---|
| Name | The name on the phone, sent to phones on the same Wi-Fi |
| Messages | Chat text, sent only to the other phone |
| Audio | Voice messages, only while the user records them. No live calls. |
| Files and docs | Only files the user picks or receives |
| Photos and videos | Only files the user picks or receives, including previews |
| Device or other IDs | The id derived from the on-device key so peers can recognize the phone. Not an advertising id. Not sent to NexusGo. |

Not collected: location, email, phone number, contacts, financial info, health, web history, crash logs, diagnostics.

Account deletion: there is no account. The in-app erase control and uninstall are the deletion paths.
