import { Note } from "../Note";

interface AuthErrorProps {
  message: string | null;
}

export function AuthError({ message }: Readonly<AuthErrorProps>) {
  if (message === null) {
    return null;
  }

  return (
    <Note className="mt-4" role="alert" tone="danger">
      {message}
    </Note>
  );
}
