import React from 'react';
import { LoginScreen } from './login-screen';

export default function LoginPage() {
  return (
    <React.Suspense fallback={null}>
      <LoginScreen />
    </React.Suspense>
  );
}
