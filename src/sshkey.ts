// SSH 키 등록 도우미: 서버 이름 뽑기, 서버의 키 등록 페이지

/** 원격 주소의 서버 이름 (git@host:a/b.git, ssh://git@host:443/a/b, https://host/a/b). 못 읽으면 '' */
export function remoteHost(url: string): string {
  if (/^file:/i.test(url.trim())) return '';
  // 두 번째 꼴(host:경로)에서 한 글자는 서버가 아니라 Windows 드라이브(C:\…)
  const m = /^[a-z+]+:\/\/(?:[^@/]*@)?([^:/]+)/i.exec(url.trim()) ?? /^(?:[^@/]*@)?([^:/\\]{2,}):/.exec(url.trim());
  return m ? m[1].toLowerCase() : '';
}

/** ssh 오류문의 서버 이름: "git@host: Permission denied (publickey)." 가 아니면 null */
export function deniedHost(msg: string): string | null {
  const m = /(?:^|\n)(?:[^@\s]*@)?([^\s:@]+): Permission denied \(publickey/.exec(msg);
  return m ? m[1].toLowerCase() : null;
}

/** 서버의 SSH 키 등록 페이지. 주소가 정해져 있는 서버만 알고, 그 밖(회사 서버 등)은 '' */
export function keyPage(host: string): string {
  const on = (d: string) => host === d || host.endsWith('.' + d);
  if (on('github.com')) return 'https://github.com/settings/ssh/new';
  if (on('gitlab.com')) return 'https://gitlab.com/-/user_settings/ssh_keys';
  if (on('bitbucket.org')) return 'https://bitbucket.org/account/settings/ssh-keys/';
  return '';
}
