import type { InternalAxiosRequestConfig } from 'axios';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import api, { createDefaultFormData } from './Index';

/**
 * Visiting the /app workspace calls createDefaultFormData, which installs an
 * interceptor on the shared client. It used to turn every JSON body into the
 * workspace's credential FormData, so after one visit to /app the admin
 * enrollment switch sent FormData and got a 422 ("Couldn't reach CORA").
 */
describe('createDefaultFormData interceptor', () => {
  let sent: InternalAxiosRequestConfig[] = [];
  const originalAdapter = api.defaults.adapter;

  beforeEach(() => {
    sent = [];
    api.defaults.adapter = async (config) => {
      sent.push(config);
      return { data: {}, status: 200, statusText: 'OK', headers: {}, config };
    };
    createDefaultFormData({ uri: 'bolt://neo4j:7687', email: 'admin@example.edu' });
  });

  afterEach(() => {
    api.defaults.adapter = originalAdapter;
  });

  it.each(['/admin/settings/enrollment', '/admin/users/3', '/admin/invites', '/auth/logout', '/learning/quiz/grade'])(
    'leaves the JSON body of %s alone',
    async (url) => {
      await api.put(url, { open_enrollment: true });
      expect(sent[0].data).not.toBeInstanceOf(FormData);
      expect(JSON.parse(sent[0].data as string)).toEqual({ open_enrollment: true });
    }
  );

  it('still adds the connection details to workspace routes', async () => {
    await api.post('/chat_bot', { question: 'hi' });
    expect(sent[0].data).toBeInstanceOf(FormData);
    expect((sent[0].data as FormData).get('uri')).toBe('bolt://neo4j:7687');
  });
});
