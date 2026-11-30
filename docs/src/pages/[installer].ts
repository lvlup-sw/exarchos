import type { APIRoute, GetStaticPaths } from 'astro';
import shell from '../../../tools/release/get-remit.sh?raw';
import powershell from '../../../tools/release/get-remit.ps1?raw';

export const getStaticPaths = (() => [
  { params: { installer: 'get-remit.sh' }, props: { script: shell } },
  { params: { installer: 'get-remit.ps1' }, props: { script: powershell } },
]) satisfies GetStaticPaths;

export const GET: APIRoute = ({ props }) =>
  new Response(props.script, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
