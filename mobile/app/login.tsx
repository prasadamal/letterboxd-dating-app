import { Redirect } from 'expo-router'

// The welcome screen signs everyone in. Older links to the log-in page still lead there.
export default function Login() {
  return <Redirect href="/welcome" />
}
