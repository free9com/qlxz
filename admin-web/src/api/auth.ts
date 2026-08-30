import client from './client';
import type { LoginResult } from './types';

export async function passwordLogin(username: string, password: string): Promise<LoginResult> {
  const { data } = await client.post<LoginResult>('/auth/password-login', {
    username,
    password,
  });
  return data;
}
