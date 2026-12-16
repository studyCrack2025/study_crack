import React from 'react';

const starters = [
  ['생각한 대학까지 높여도 될까요?', '제가 생각한 대학과 추천 후보를 비교해서, 한 곳을 높이면 다른 군은 어떻게 바뀌는지 알고 싶어요.'],
  ['제 점수와 합격 가능성은 어떻게 나왔나요?', '이 전형에서 제 점수와 예상 컷이 어떻게 연결되는지, 왜 이 단계인지 설명해 주세요.'],
  ['가·나·다군을 어떻게 짤까요?', '제가 실제로 다닐 곳을 남겨 두고, 한 군에 도전한다면 어디가 좋을까요?'],
  ['대학과 학과 중 무엇을 바꿔 볼까요?', '대학을 유지하고 학과를 바꾸는 안과, 전공을 지키고 대학을 바꾸는 안을 비교해 주세요.']
];

export function WrittenQuestionStarters({ first, questions, draft, onInsert, dialogRef }) {
  const [pending, setPending] = React.useState(''), [notice, setNotice] = React.useState('');
  const feedback = React.useRef(null);
  React.useLayoutEffect(() => {
    if (pending || notice) feedback.current?.scrollIntoView({ block: 'nearest' });
  }, [pending, notice]);
  const saved = Array.isArray(questions) ? questions.filter(q => typeof q === 'string' && q.trim() && q.length <= 500).slice(0, 5) : [];
  const choose = (text, append = false) => {
    setPending('');
    setNotice('');
    if (draft.includes(text)) return setNotice('입력창에 이미 있는 질문이에요.');
    const next = draft.trim() ? draft + '\n' + text : text;
    if (next.length > 2000) return setNotice('질문을 더하면 2,000자를 넘어요. 작성 중인 내용을 조금 줄여 주세요.');
    if (draft.trim() && !append) return setPending(text);
    dialogRef?.current?.close();
    onInsert(next);
  };
  const options = <div className="consulting-chat-starter-list">
    {saved.length > 0 && <details><summary>조사서에 적은 질문부터</summary>{saved.map((q, i) => <button type="button" key={i} onClick={() => choose(q)}>{q}</button>)}</details>}
    {starters.map(([label, text]) => <button type="button" key={label} onClick={() => choose(text)}>{label}</button>)}
    {pending ? <div className="consulting-chat-starter-append"><p>{pending}</p>
      <button type="button" onClick={() => choose(pending, true)}>작성한 글에 이어 넣기</button>
      <button type="button" onClick={() => setPending('')}>취소</button>
    </div> : null}
    <small role="status" ref={feedback}>{notice || '선택하면 입력창에만 들어가요. 직접 쓰거나 사진을 보내셔도 돼요.'}</small>
  </div>;
  return first ? <section className="consulting-chat-starter" aria-label="첫 질문 선택">
    <strong>안녕하세요. 스터디크랙 정시 상담입니다.</strong>
    <p>{Array.isArray(questions) && '기초조사서에 적어 주신 내용은 다시 쓰지 않으셔도 돼요. '}가장 먼저 결정하고 싶은 걸 골라 주세요. 생각해 둔 대학이나 학과가 있다면 그곳부터 함께 볼게요.</p>
    {options}
  </section> : <dialog ref={dialogRef} id="written-examples" className="consulting-chat-starter consulting-chat-examples" aria-labelledby="written-examples-title" onClose={() => { setNotice(''); setPending(''); }}>
    <div className="consulting-chat-examples-head">
      <strong id="written-examples-title">질문 예시</strong>
      <button type="button" aria-label="질문 예시 닫기" onClick={() => dialogRef.current.close()}>닫기</button>
    </div>
    {options}
  </dialog>;
}
