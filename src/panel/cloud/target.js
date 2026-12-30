// Selected at build time. The API, account links and disclosure must agree.
export const api = import.meta.storeBuild ? 'https://harness203.dev/api/harnesscloud' : 'https://staging.harness203.dev/api/harnesscloud';
export const site = new URL(api).origin;
export const serviceName = import.meta.storeBuild ? 'Harness203 Cloud' : 'Harness203 Cloud staging';
