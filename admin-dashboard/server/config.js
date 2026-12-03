/**
 * Dashboard server configuration, read from admin-dashboard/.env.
 *
 * Every value here is a secret or server-only setting. None of them may use a
 * VITE_ prefix, because Vite would copy such values into the browser bundle.
 * Error messages name the variable that is wrong but never echo its value.
 */

export const DEFAULT_PORT = 3002

export function loadDotEnvIfPresent() {
  try {
    process.loadEnvFile()
  } catch {
    // No .env file: the checks in loadConfig() explain what is missing.
  }
}

export function loadConfig(env = process.env) {
  const problems = []

  const port = env.PORT?.trim() ? Number(env.PORT.trim()) : DEFAULT_PORT
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    problems.push('PORT must be a whole number between 1 and 65535.')
  }

  const databaseUrl = env.DATABASE_URL?.trim() ?? ''
  if (!databaseUrl) {
    problems.push('DATABASE_URL is missing. See .env.example for where to find it in Supabase.')
  } else if (!/^postgres(ql)?:\/\//.test(databaseUrl)) {
    problems.push('DATABASE_URL must start with postgresql:// (the value is not shown, to keep the password private).')
  }

  const adminPassword = env.ADMIN_PASSWORD ?? ''
  if (adminPassword.length < 10) {
    problems.push('ADMIN_PASSWORD must be at least 10 characters. It is the password the owner types to sign in.')
  }

  const sessionSecret = env.SESSION_SECRET ?? ''
  if (sessionSecret.length < 32) {
    problems.push('SESSION_SECRET must be at least 32 random characters. See .env.example for a command that makes one.')
  }

  if (problems.length > 0) {
    const error = new Error(`Dashboard configuration problems:\n  - ${problems.join('\n  - ')}`)
    error.isConfigError = true
    throw error
  }

  return {
    port,
    databaseUrl,
    adminPassword,
    sessionSecret,
    // Secure cookies need HTTPS. Turn on when the dashboard is deployed behind HTTPS.
    secureCookies: env.COOKIE_SECURE === 'true',
  }
}
