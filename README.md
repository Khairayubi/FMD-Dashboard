# Tracepoint

Light Windows report dashboard built with React, TypeScript, Vite and Supabase. The same app supports a local demo and a signed-in, read-only report viewer.

## Run on Windows

Use Node.js 24 and npm. From PowerShell in this folder, run `npm.cmd ci` on a fresh checkout. Dependencies are already installed in this workspace.

```powershell
npm.cmd run dev
```

Open [Tracepoint at 127.0.0.1:5173](http://127.0.0.1:5173/). Press Ctrl+C in the terminal to stop it.

With both Supabase settings blank, the site shows fictional devices. Try **Add report → Use sample → Review report → Save report**. Additional demo reports are stored in this tab’s session storage. Download any reports you want to keep before closing the tab. Demo data stays separate and is never automatically uploaded.

## Use the existing Supabase table

This version uses your existing database as-is. Run **no SQL scripts**. The files under `supabase/` document earlier database designs and are only exercised in isolated local tests.

1. Keep the existing project URL and publishable key in `.env.local`. Use [.env.example](.env.example) for the variable names. Never put a database password, secret or service role key in the website.
2. Run `npm.cmd run dev` and sign in with the dashboard account. Use **Refresh reports** to fetch the latest rows visible to that session.
3. To try the layout without a cloud read, choose **Preview report → Use JSON sample → Review report → Open preview**. **Close preview** returns to the Supabase results. The preview is held in memory only and clears on reload or sign-out.

## Visibility and data handling

- The signed-in website reads `public.lost_device_reports` with the eleven columns `id`, `created_at`, `hostname`, `username`, `model`, `ip`, `location`, `geo_loc`, `org`, `networks`, `profiles`. The bigint ID is requested as text so the browser preserves all digits. Results are sorted newest first and fetched in pages of 100.
- Supabase decides which rows are visible. With only the supplied INSERT policy, [PostgreSQL row security](https://www.postgresql.org/docs/current/sql-createpolicy.html) returns no visible rows for regular users even when the table contains data. A missing SELECT privilege can instead produce a permissions error. Neither result proves that the table is empty.
- The dashboard does not assume an owner column, a separate table, a private broadcast trigger or permission to delete. It does not write to Supabase. No elevated keys are used.
- For local review, paste one completed text report or a JSON object like [examples/report.json](examples/report.json) for a device you own or manage. A JSON object may include its numeric ID and creation timestamp. A preview never takes on the identity of a database row. Remove private details before sharing or downloading a report.
- The viewer reconstructs a text report from the nine fields. Formatting can differ from the original text.

## Input format

Example with fictional identifiers for testing. Paste this block into **Preview report** or use **Add report** in demo mode.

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
- The script's message has no capture timestamp or USB serial number. Cloud reports use the database timestamp. A preview without a timestamp uses the current local time. It groups reports by case-insensitive computer host name. Two computers with the same host name share a history. The laptop image illustrates the reporting computer.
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
