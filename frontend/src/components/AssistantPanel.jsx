import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faPaperPlane, faRobot } from '@fortawesome/free-solid-svg-icons';
import { useEffect, useMemo, useState } from 'react';
import { closeLoadingAlert, showErrorAlert, showLoadingAlert } from '../lib/alerts';

const DEFAULT_PROMPTS = [
  'Que debo revisar en este animal?',
  'Por que se genero este estado?',
  'Que acciones preventivas recomiendas?'
];

export function AssistantPanel({ api, deviceId, analysis, historyLimit }) {
  const [question, setQuestion] = useState(DEFAULT_PROMPTS[0]);
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const statusText = useMemo(() => {
    if (!analysis?.estado) return 'Sin analisis';
    return `${analysis.estado} / ${analysis.alertLevel || 'none'}`;
  }, [analysis]);

  useEffect(() => {
    setMessages([]);
    setError('');
    setQuestion(DEFAULT_PROMPTS[0]);
  }, [deviceId]);

  async function askAssistant(nextQuestion = question) {
    const cleanQuestion = String(nextQuestion || '').trim();
    if (!deviceId || !cleanQuestion) return;

    const history = messages.slice(-6).map((message) => ({
      role: message.role,
      content: message.content
    }));
    const userMessage = { role: 'user', content: cleanQuestion };

    setMessages((current) => [...current, userMessage]);
    setQuestion('');
    setLoading(true);
    setError('');
    showLoadingAlert('Consultando asistente', 'Generando recomendacion preventiva...');

    try {
      const payload = await api.assistant(deviceId, {
        question: cleanQuestion,
        limit: historyLimit,
        history
      });
      const assistant = payload.assistant || {};

      closeLoadingAlert();
      setMessages((current) => [
        ...current,
        {
          role: 'assistant',
          content: assistant.answer || 'No se genero respuesta.',
          provider: assistant.provider,
          fallbackUsed: assistant.fallbackUsed
        }
      ]);
    } catch (requestError) {
      const message = requestError.message || 'No se pudo consultar el asistente';
      setError(message);
      closeLoadingAlert();
      showErrorAlert('Error en asistente', message);
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(event) {
    event.preventDefault();
    askAssistant();
  }

  return (
    <article className="assistant-card">
      <div className="section-heading">
        <div>
          <span>Asistente IA</span>
          <strong>Consulta preventiva</strong>
        </div>
        <FontAwesomeIcon icon={faRobot} />
      </div>

      <div className="assistant-context">
        <span>Estado actual</span>
        <strong>{statusText}</strong>
      </div>

      <div className="quick-prompts">
        {DEFAULT_PROMPTS.map((prompt) => (
          <button
            className="ghost-button"
            disabled={loading}
            key={prompt}
            onClick={() => askAssistant(prompt)}
            type="button"
          >
            {prompt}
          </button>
        ))}
      </div>

      <div className="chat-log">
        {messages.length ? messages.map((message, index) => (
          <div className={`chat-message role-${message.role}`} key={`${message.role}-${index}`}>
            <span>{message.role === 'user' ? 'Tu' : `Asistente${message.provider ? ` (${message.provider})` : ''}`}</span>
            <p>{message.content}</p>
          </div>
        )) : (
          <div className="chat-empty">Haz una pregunta sobre el estado del animal.</div>
        )}
      </div>

      {error ? <div className="assistant-error">{error}</div> : null}

      <form className="assistant-form" onSubmit={handleSubmit}>
        <input
          disabled={loading || !deviceId}
          onChange={(event) => setQuestion(event.target.value)}
          placeholder="Pregunta al asistente..."
          value={question}
        />
        <button className="primary-button" disabled={loading || !question.trim()} type="submit">
          <FontAwesomeIcon icon={faPaperPlane} />
          {loading ? 'Consultando' : 'Enviar'}
        </button>
      </form>
    </article>
  );
}
