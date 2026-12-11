const retiredRoutes = [
  /^\/api\/(?:browser(?:-sites|-engine|-profiles|-evidence)?|computers|team-computers|local-computer|local-vm|shared-computers|published-pages|published-apps)(?:\/|$)/,
  /^\/api\/bots\/[^/]+\/(?:browser(?:-sign-ins)?|computer|desktop|local-vm|data)(?:\/|$)/,
  /^\/api\/internal\/(?:browser|computer|computer-control|data|device|pages|phone|vm-exec)(?:\/|$)/,
  /^\/api\/internal\/apps\/(?:publish|hosting)(?:\/|$)/,
  /^\/api\/threads\/[^/]+\/messages\/[^/]+\/app\/publish(?:\/|$)/,
];

export function retiredProductRoute(path: string): boolean {
  return retiredRoutes.some((pattern) => pattern.test(path));
}
