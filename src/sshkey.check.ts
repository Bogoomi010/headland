// node src/sshkey.check.ts
import assert from 'node:assert';
import { deniedHost, keyPage, remoteHost } from './sshkey.ts';

assert.equal(remoteHost('git@github.com:a/b.git'), 'github.com');
assert.equal(remoteHost('ssh://git@ssh.github.com:443/a/b.git'), 'ssh.github.com');
assert.equal(remoteHost('https://GitLab.com/a/b.git'), 'gitlab.com');
assert.equal(remoteHost('https://user@git.example.kr:8443/a/b'), 'git.example.kr');
assert.equal(remoteHost('C:\\repos\\b.git'), ''); // 로컬 경로는 서버 없음
assert.equal(remoteHost('../b.git'), '');
for (const u of ['file:///C:/repos/b.git', 'file:///srv/git/x.git', 'file://nas/b.git']) assert.equal(remoteHost(u), '');

assert.equal(deniedHost('git@git.example.kr: Permission denied (publickey).\nfatal: Could not read from remote repository.'), 'git.example.kr');
assert.equal(deniedHost("Warning: Permanently added 'x'\r\ngit@ssh.github.com: Permission denied (publickey).\r\n"), 'ssh.github.com');
assert.equal(deniedHost('fatal: Authentication failed for https://github.com/a/b'), null);

assert.equal(keyPage('ssh.github.com'), 'https://github.com/settings/ssh/new');
assert.equal(keyPage('gitlab.com'), 'https://gitlab.com/-/user_settings/ssh_keys');
assert.equal(keyPage('notgithub.com'), '');
assert.equal(keyPage('git.example.kr'), '');
console.log('ok');
