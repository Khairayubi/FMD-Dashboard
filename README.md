# Tracepoint

Light Windows report dashboard built with React, TypeScript, Vite and Supabase. The same app supports a local demo and a signed-in workspace for saving reports.

## Run on Windows

Use Node.js 24 and npm. From PowerShell in this folder, run `npm.cmd ci` on a fresh checkout. Dependencies are already installed in this workspace.

```powershell
npm.cmd run dev
```

Open [Tracepoint at 127.0.0.1:5173](http://127.0.0.1:5173/). Press Ctrl+C in the terminal to stop it.

With both Supabase settings blank, the site shows fictional devices. Try **Add report → Use sample → Review report → Save report**. Additional demo reports are stored in this tab’s session storage. Download any reports you want to keep before closing the tab. Demo data stays separate and is never automatically uploaded.

## Connect the standalone lost_device_reports table

1. Create a project in the [Supabase dashboard](https://supabase.com/dashboard). Choose the Free plan if that suits your needs.
2. Open **SQL Editor → New query** and run [supabase/dashboard.sql](supabase/dashboard.sql) once. This is the only setup file for this version. It supports the standalone table with a bigint identity ID and nine report fields, or an empty project. If the table is a view or the former linked copy with a `report_id` column, the script stops. Preserve that database and review the schema before proceeding.
3. In **Authentication → Users**, create an email/password user and mark the email confirmed. These are your dashboard login credentials. If only invited users should have access, disable public sign-ups in your Supabase Auth settings.
4. In your project’s **Connect** dialog or project settings, copy the project URL and [publishable key](https://supabase.com/docs/guides/getting-started/api-keys). Edit `.env.local` next to `package.json`. If it’s missing, copy [.env.example](.env.example) first. Replace both placeholders below.

```dotenv
VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_REPLACE_ME
```

5. Restart `npm.cmd run dev` after changing local settings. If only SQL changed, refresh the page. Sign in, then choose **Add report → Use JSON sample → Review report → Save report**. Refresh the page and look for **LAB-PC** in **Report history**. Choose **View report → Verify in lost_device_reports** to check the saved ID, hostname and time.
6. Use **View report** to download a text version or delete an imported report. Sign out through the avatar menu on a shared computer.

Vite includes frontend configuration in the built site. Keep database passwords, secret keys and service role keys out of frontend files and environment variables. Only the project URL and an `sb_publishable_` key are needed. Keep `.env.local` untracked.

## How storage works

- The Supabase client uses [email and password sign-in](https://supabase.com/docs/guides/auth/passwords) and the Data API. No separate application server is required.
- The dashboard reads and saves the nine text fields directly in `public.lost_device_reports`. PostgreSQL supplies a numeric ID, a timestamp and the signed-in user's ID. [Row Level Security](https://supabase.com/docs/guides/database/postgres/row-level-security) restricts reports to their owner. The migration removes the anonymous insert policy and revokes anonymous access.
- The final SQL result shows total, owned and unassigned row counts. The script adds a nullable `owner_id` before setting the default for new rows. Existing unassigned rows stay private. A Windows username or hostname cannot prove which Supabase user owns a report. For a report you own, review a trusted copy and import it while signed in. No bulk reassignment is performed. Account deletion cascades to its own reports.
- A [private broadcast](https://supabase.com/docs/guides/realtime/authorization) signals that a user's reports changed. The payload contains no report text. The client reloads its authorized history in pages of 100 for local filtering and search. This design is intended for a modest personal history.
- The avatar menu shows live update status. If the socket is unavailable, use **Refresh reports**. Verify the SQL script ran completely and Realtime is enabled in the project.
- The app accepts the text of a completed report. It does not execute PowerShell, collect device information or post to a notification topic.

## Structured reports

For a device you own or manage, choose **Add report → Use JSON sample** or paste one object like [examples/report.json](examples/report.json). Only `hostname` is required. The remaining fields take text or null. Use city, region and country for `location`, and latitude and longitude separated by a comma for `geo_loc`. Use Windows text lines for `networks` and `profiles`. Leave out sensitive details you do not need. Review the report before saving.

The viewer reconstructs a Windows text report from the saved fields. Formatting may differ from the original pasted text. This version does not query the legacy `device_reports` table. Leave the old schema, report_columns, structured_reports and check_report_access SQL files unused with the standalone schema.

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
