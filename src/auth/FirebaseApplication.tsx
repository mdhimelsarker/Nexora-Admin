import { FirebaseAuthProvider } from './AuthContext'
import { FirebaseAdminApp } from './FirebaseAdminApp'

export default function FirebaseApplication() {
  return <FirebaseAuthProvider><FirebaseAdminApp /></FirebaseAuthProvider>
}
