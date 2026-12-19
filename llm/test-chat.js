// OpenAI-compatible chat. No client output cap or countdown timeout.
async function readCompletion(response, onText, onProgress) {
  let usage, finish, completed = false, hasText = false;
  function chunk(data) {
    if (data.error) throw new Error(data.error.message || 'Model stream failed');
    if (data.usage) usage = data.usage;
    const choice = data.choices?.[0];
    if (!choice) return;
    if (choice.finish_reason) finish = choice.finish_reason;
    const part = choice.delta || choice.message;
    if (typeof part?.content === 'string' && part.content) {
      hasText = true;
      onText(part.content);
    } else if (!hasText && (part?.reasoning_content || part?.reasoning)) {
      onProgress('Thinking…');
    }
  }
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error('HTTP ' + response.status + ' ' + (body?.error?.message || response.statusText));
  }
  if (!response.headers.get('content-type')?.includes('text/event-stream')) {
    chunk(await response.json());
    completed = true;
  } else {
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = '';
    function event(frame) {
      const body = frame.split(/\r?\n/).filter(line => line.startsWith('data:'))
        .map(line => line.slice(5).trimStart()).join('\n').trim();
      if (!body) return;
      if (body === '[DONE]') { completed = true; return; }
      chunk(JSON.parse(body));
    }
    try {
      while (!completed) {
        const {value, done} = await reader.read();
        if (done) {
          if (buffer.trim()) event(buffer);
          break;
        }
        buffer += value;
        const frames = buffer.split(/\r?\n\r?\n/);
        buffer = frames.pop();
        for (const frame of frames) event(frame);
      }
    } finally {
      await reader.cancel().catch(() => {});
    }
    if (!completed && !finish) throw new Error('Stream ended before completion.');
  }
  return {usage, finish, hasText};
}

function setChatBusy(busy) {
  for (const id of ['chat-send-btn', 'chat-model', 'chat-ping-btn', 'chat-key']) {
    document.getElementById(id).disabled = busy;
  }
  document.getElementById('chat-cancel-btn').disabled = !busy;
}

function cancelChat() {
  currentChatController?.abort();
}

async function sendChat() {
  if (currentChatController) return;
  const get = id => document.getElementById('chat-' + id);
  const key = get('key').value.trim();
  const prompt = get('prompt').value.trim();
  const model = get('model').value;
  const error = get('error'), output = get('output'), status = get('status');
  if (!key || !prompt || !model) {
    error.style.display = 'block';
    error.textContent = !key ? 'Enter your LiteLLM API key.' : !prompt ? 'Enter a prompt.' : 'Select a model.';
    return;
  }
  error.style.display = 'none';
  get('usage').textContent = '';
  status.textContent = 'Connecting…';
  output.replaceChildren();
  const started = performance.now();
  const timer = () => { get('timer').textContent = ((performance.now() - started) / 1000).toFixed(1) + 's'; };
  timer();
  const clock = setInterval(timer, 500);
  const controller = currentChatController = new AbortController();
  setChatBusy(true);
  const payload = {
    model, messages: [{role: 'user', content: prompt}],
    stream: true, stream_options: {include_usage: true}
  };
  if (model === 'qwen4-35b') {
    payload.reasoning_effort = 'none';
    payload.chat_template_kwargs = {enable_thinking: false};
  }

  let pending = '', frame;
  const text = output.appendChild(document.createTextNode(''));
  function flush() {
    frame = null;
    if (!pending) return;
    text.appendData(pending);
    pending = '';
  }
  function progress(label) {
    if (status.textContent !== label) status.textContent = label;
  }
  try {
    const res = await fetch('/models/v1/chat/completions', {
      method: 'POST', redirect: 'error', signal: controller.signal,
      headers: {'Content-Type': 'application/json', 'Authorization': 'Bearer ' + key},
      body: JSON.stringify(payload)
    });
    const {usage, finish, hasText} = await readCompletion(res, piece => {
      progress('Streaming…');
      pending += piece;
      if (frame == null) frame = requestAnimationFrame(flush);
    }, progress);
    if (!hasText) text.data = '[No text returned]';
    status.textContent = finish === 'length' ? 'Model limit reached' : 'Completed';
    if (usage) get('usage').textContent =
      (usage.prompt_tokens ?? 0) + ' prompt + ' + (usage.completion_tokens ?? 0) + ' completion tokens';
  } catch (err) {
    if (controller.signal.aborted) status.textContent = 'Cancelled';
    else {
      status.textContent = 'Failed';
      error.style.display = 'block';
      error.textContent = err.message.replaceAll(key, '[redacted]');
    }
  } finally {
    cancelAnimationFrame(frame);
    flush();
    clearInterval(clock);
    timer();
    setChatBusy(false);
    currentChatController = null;
  }
}
