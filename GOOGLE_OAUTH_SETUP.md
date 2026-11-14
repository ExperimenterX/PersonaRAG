# Google OAuth Setup Guide for PersonaRAG

This step-by-step guide walks you through registering your OAuth 2.0 application in the **Google Cloud Console** to enable Google Sign-In and auto-provisioned workspaces for your users.

---

## 1. Create or Select a Google Cloud Project

1. Navigate to the [Google Cloud Console](https://console.cloud.google.com/).
2. At the top-left project dropdown, click **New Project**.
3. Name your project (e.g., `personarag-platform`) and click **Create**.

---

## 2. Configure the OAuth Consent Screen

1. In the left navigation menu, go to **APIs & Services** &rarr; **OAuth consent screen**.
2. Under **User Type**, select **External** (allows any Google account to sign in) and click **Create**.
3. Fill in the required **App Information**:
   - **App name**: `PersonaRAG`
   - **User support email**: Your email (e.g. `shankar.bhavani.in@gmail.com`)
   - **Developer contact information**: Your email
4. Click **Save and Continue**.
5. On the **Scopes** page:
   - Click **Add or Remove Scopes**.
   - Select:
     - `.../auth/userinfo.email` (See your primary Google Account email address)
     - `.../auth/userinfo.profile` (See your personal info, including public profile name)
     - `openid` (Associate you with your personal info on Google)
   - Click **Update** and then **Save and Continue**.
6. Under **Test users** (while in testing mode):
   - Add your test Google accounts (e.g. `shankar.bhavani.in@gmail.com`).
   - Click **Save and Continue**.

---

## 3. Create OAuth 2.0 Credentials (Client ID)

1. Go to **APIs & Services** &rarr; **Credentials**.
2. Click **+ Create Credentials** at the top and choose **OAuth client ID**.
3. Set **Application type** to **Web application**.
4. Set **Name** to `PersonaRAG Web Client`.
5. Under **Authorized JavaScript origins**, click **+ Add URI** and add:
   - `http://localhost:3000` (for local development)
   - `https://your-production-domain.com` (for production)
6. Under **Authorized redirect URIs**, click **+ Add URI** and add:
   - `http://localhost:3000/api/v1/auth/google/callback`
   - `http://localhost:3000`
7. Click **Create**.
8. A modal will display your **Client ID** (e.g. `1234567890-abcdefg.apps.googleusercontent.com`).

---

## 4. Configure PersonaRAG Environment Variable

Add your Google Client ID to your `.env.local` or `.env`:

```bash
NEXT_PUBLIC_GOOGLE_CLIENT_ID=1234567890-abcdefg.apps.googleusercontent.com
```

---

## 5. How PersonaRAG Handles Google Sign-In

When a user signs in via Google:
1. Google verifies their account and returns their verified identity (`email`, `name`, `sub`).
2. The endpoint `/api/v1/auth/google` receives the profile.
3. If this is a first-time user, PersonaRAG:
   - Creates a dedicated `User` account.
   - Automatically provisions a **Personal Workspace (Organization)** for that individual.
   - Creates their default **Personal Knowledge Base**.
   - Spawns their initial **Personal Grounded Assistant**.
4. All future documents uploaded, embeddings generated, and chat interactions are strictly isolated within that user's personal workspace.
