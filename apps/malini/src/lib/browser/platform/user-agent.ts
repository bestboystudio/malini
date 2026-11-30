export function siteUserAgent(electronUserAgent: string): string {
	return electronUserAgent
		.replace(/(?<=\(KHTML, like Gecko\) )\S+ (?=Chrome\/)/u, '')
		.replace(/Chrome\/(\d+)\S*/u, 'Chrome/$1.0.0.0');
}

export function googleSignInUserAgent(userAgent: string): string {
	return userAgent.replace(/Chrome\/\S+/u, 'Chrome').replace(/ Electron\/\S+/u, '');
}
