import http from 'k6/http';
import { check } from 'k6';

export default function () {
  const res = http.get('https://web-staging-del-7ke.pages.dev/');
  check(res, { 'status 200': (r) => r.status === 200 });
}
