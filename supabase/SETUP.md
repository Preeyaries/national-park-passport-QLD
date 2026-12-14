# Connect the app to Supabase

The app runs in demo mode until these steps are done. Demo mode keeps everything in one browser.
After setup, accounts, stamps, photos, friend tags and the public feed are stored in Supabase.

## 1. Create the project

1. Sign up at https://supabase.com and create a new project. The free plan is enough.
2. Wait until the project has finished starting.

## 2. Create the tables and rules

1. Open **SQL Editor**, then **New query**.
2. Paste everything from `supabase/schema.sql` and press **Run**.

This creates three tables (`profiles`, `visits`, `tags`), the row level security rules, and a private `photos` bucket.

## 3. Connect the app

1. Open **Project Settings**, then **API**.
2. Copy **Project URL** and the **anon public** key into `app/js/config.js`:

```js
const SUPABASE_URL = 'https://your-project.supabase.co';
const SUPABASE_ANON_KEY = 'your-anon-key';
```

The anon key is designed to be public, so it is fine to commit it. Never put the `service_role` key in the app.

## 4. Allow your site addresses

Open **Authentication**, then **URL Configuration**:

- **Site URL**: `https://preeyaries.github.io/national-park-passport-QLD/app/`
- **Redirect URLs**: add the Site URL above and `http://localhost:8000/app/` for local testing.

The confirmation and password reset links in emails only open addresses in this list.

## 5. Check the email and password settings

Open **Authentication**, then **Sign In / Providers**, then **Email**.

- **Email** sign-in is on by default. Leave it on.
- **Confirm email** is on by default. A new user must click the link in the confirmation email before the first sign-in. For quick testing you can turn it off, then a new account signs in straight away. Turn it back on before real people use the app.
- Supabase's built-in email sender only sends a few emails per hour and is meant for testing. Before real users sign up, add your own email service under **Authentication**, then **Emails**, then **SMTP Settings**.

### How sign-in works in the app

| Action | What happens |
| --- | --- |
| Create account | Email, username and a password of at least 8 characters. With Confirm email on, the user gets a confirmation link first |
| Sign in | Email and password |
| Forgot password? | Sends a reset link. Opening it shows a "Set a new password" box in the app |
| Continue with Google | Works after step 6 |

## 6. Sign in with Google (optional)

1. In Google Cloud Console, create an OAuth client ID of type **Web application**.
2. Add `https://your-project.supabase.co/auth/v1/callback` as an authorised redirect URI.
3. In Supabase, open **Authentication**, then **Providers**, then **Google**, and paste the client ID and secret.

Until this is done, use email and password. The Google button shows an error message instead of signing in.

## How friend tags work

1. You check in and type `@username` in "Who did you go with?".
2. Your friend sees **Tag requests** next to their name after signing in.
3. **Accept** adds the same park stamp to their passport, marked "Stamp shared by @you". **Decline** removes the request.

A friend never gets a stamp, or appears linked to your visit, without accepting.

## Who can see what

| Data | Who can read it |
| --- | --- |
| Usernames | Everyone |
| A public visit and its photo | Everyone, including people who are not signed in |
| A private visit and its photo | You, and a friend you tagged in it |
| Tag requests | Only the two people involved |

You can only create, change or delete your own visits and photos. These rules were tested against a local Postgres copy of the schema, not yet against a live Supabase project.
