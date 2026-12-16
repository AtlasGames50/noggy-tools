export function deviceName(ua='',platform='',touch=0){
 if(/iPad/i.test(ua)||(/Mac/i.test(platform||ua)&&touch>1))return 'iPad';
 if(/iPhone|iPod/i.test(ua))return 'iPhone';
 if(/Android/i.test(ua))return 'Android';
 if(/Windows|Mac|Linux|CrOS/i.test(ua+' '+platform))return 'PC';
 return 'その他の端末';
}
export function conflictNames(localName,localId,remoteId,names){
 const remoteName=remoteId===localId?localName:names[remoteId];
 return {local:localName+'を採用',remote:!remoteName?'保存元未確認のデータを採用':remoteName===localName?remoteName+'（保存済みデータ）を採用':remoteName+'を採用',localName,remoteName:remoteName||'保存元未確認'};
}
