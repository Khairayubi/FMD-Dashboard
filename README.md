# Tracepoint

Light Windows report dashboard built with React, TypeScript, Vite and Supabase. The same app supports a local demo and a signed-in workspace for saving reports.

## Run on Windows

Use Node.js 24 and npm. From PowerShell in this folder, run `npm.cmd ci` on a fresh checkout. Dependencies are already installed in this workspace.

```powershell
npm.cmd run dev
```

Open [Tracepoint at 127.0.0.1:5173](http://127.0.0.1:5173/). Press Ctrl+C in the terminal to stop it.

With both Supabase settings blank, the site shows fictional devices. Try **Add report → Use sample → Review report → Save report**. Additional demo reports are stored in this tab’s session storage. Download any reports you want to keep before closing the tab. Demo data stays separate and is never automatically uploaded.

## Connect a Supabase project when ready

1. Create a project in the [Supabase dashboard](https://supabase.com/dashboard). Choose the Free plan if that suits your needs.
2. Open the project's **SQL Editor → New query**. Copy the entire contents of [supabase/schema.sql](supabase/schema.sql) and run it. It creates `public.device_reports`, per-user access policies, an index and a private Realtime broadcast trigger. It can be run again on the same Tracepoint schema. Use a dedicated project or inspect existing permissions first if you already have tables or policies with these names.
3. In **Authentication → Users**, create an email/password user and mark the email confirmed. These are your dashboard login credentials. If only invited users should have access, disable public sign-ups in your Supabase Auth settings.
4. In your project’s **Connect** dialog or project settings, copy the project URL and [publishable key](https://supabase.com/docs/guides/getting-started/api-keys). Edit `.env.local` next to `package.json`. If it’s missing, copy [.env.example](.env.example) first. Replace both placeholders below.

```dotenv
VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_REPLACE_ME
```

5. Restart `npm.cmd run dev` and sign in with the user from step 3. The connected workspace starts empty. Paste the example below under **Add report** and confirm **Save report**. Refresh to confirm it persists. Open another tab with the same account to check live updates when a report is added or deleted.
6. Use **View report** to download the original text or delete an imported report. Sign out through the avatar menu on a shared computer.

Vite includes frontend configuration in the built site. Keep database passwords, secret keys and service role keys out of frontend files and environment variables. Only the project URL and an `sb_publishable_` key are needed. Keep `.env.local` untracked.

## How storage works

- The Supabase client uses [email and password sign-in](https://supabase.com/docs/guides/auth/passwords) and the Data API. No separate application server is required.
- Each report is an immutable row. The app inserts only the text body. PostgreSQL assigns the ID, owner and creation time. [Row Level Security](https://supabase.com/docs/guides/database/postgres/row-level-security) limits reads and deletes to the signed-in owner. Anonymous database access is disabled for this table.
- A [private broadcast](https://supabase.com/docs/guides/realtime/authorization) signals that a user's reports changed. The payload contains no report text. The client reloads its authorized history in pages of 100 for local filtering and search. This design is intended for a modest personal history.
- The avatar menu shows live update status. If the socket is unavailable, use **Refresh reports**. Verify the SQL script ran completely and Realtime is enabled in the project.
- The app accepts the text of a completed report. It does not execute PowerShell, collect device information or post to a notification topic.

## Structured reports

For a device you own or manage, choose **Add report → Use JSON sample** or paste one object like [examples/report.json](examples/report.json). Only `hostname` is required. The remaining fields take text or null. Use city, region and country for `location`, and latitude and longitude separated by a comma for `geo_loc`. Use Windows text lines for `networks` and `profiles`. Leave out sensitive details you do not need. Review the report before saving.

The form converts JSON to the existing Windows text format before saving. Downloads use that format too. Supabase supplies the UUID, timestamp and owner. No database changes are needed for the form.

To see these fields as columns in Supabase, run [supabase/report_columns.sql](supabase/report_columns.sql) after the base schema in SQL Editor on PostgreSQL 15 or later. This adds a read-only view named `public.lost_device_reports` over `public.device_reports`. Existing rows appear automatically. The view uses the calling user's permissions. Keep row security enabled. The SQL editor's admin role can see all accounts. Always import through the signed-in dashboard, never write directly to the view.

## Input format

Example with fictional identifiers for testing. Paste only this text block into **Add report**.

```text
LOST DEVICE REPORT
HOST : LAB-PC
USER : LAB-PC\Alex
MODEL: Dell XPS 15 9530
IP   : 192.0.2.12 | Karachi, Sindh, PK | Example Network
LOC  : 24.8600,67.0100
NETWORKS:
Interface name : Wi-Fi
SSID 1 : Campus
    Authentication : WPA2-Personal
    Encryption : CCMP
    BSSID 1 : 02:00:00:00:00:01
         Signal : 78%
         Radio type : 802.11ax
         Band : 5 GHz
         Channel : 36
SAVED PROFILES:
    All User Profile : Campus
    All User Profile : Studio
```

- Import one report at a time, up to 128 KiB. The parser expects English Windows field names and a host name. A failed IP lookup or empty Wi-Fi section is fine. Remove secrets before you save. Account names, IP addresses, nearby access point identifiers, locations and profile names may be sensitive. Avoid sharing reports on public notification topics.
- The script's message has no capture timestamp or USB serial number. The dashboard uses the time the report was saved, displayed in the browser's timezone. It groups reports by case-insensitive computer host name. Two computers with the same host name share a history. The laptop image illustrates the reporting computer.
- **Nearby networks** shows the strongest signal for each listed network. Click a row for all its access points. **In range** means a saved profile name matched a visible SSID in that report. It does not indicate an active connection.
- The demo map is a local illustration. IP coordinates are approximate. For a real report, **Load map** requests [OpenStreetMap tiles](https://operations.osmfoundation.org/policies/tiles/) for that area. **Open in Maps** shares the coordinates or place with Google Maps. Until you choose either option, no external map service is contacted.

## Checks and deployment

```powershell
npm.cmd test
npm.cmd run build
npm.cmd run preview
```

Tests run locally. They cover report parsing, tab storage, the SDK's REST requests using a simulated HTTP response and SQL policies in an in-memory PostgreSQL database with simulated Auth and Realtime functions. They do not contact a real project.

For deployment, configure both public environment variables in your hosting provider's build settings, build the app and serve `dist/` over HTTPS. Rebuild after changing the variables. The local Vite server is for development.
