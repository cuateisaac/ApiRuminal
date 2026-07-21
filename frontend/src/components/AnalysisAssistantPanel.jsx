import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faPaperPlane, faRobot } from '@fortawesome/free-solid-svg-icons';
import { useState } from 'react';
import { closeLoadingAlert, showErrorAlert, showLoadingAlert } from '../lib/alerts';

const QUICK_QUESTIONS = [
  'Interpreta el estado actual del animal',
  'Que debo revisar en campo?',
  'Explica reglas, modelo e Isolation Forest'
];

export function AnalysisAssistantPanel({ api, deviceId, deviceLabel, historyLimit, model }) {
  const [question, setQuestion] = useState(QUICK_QUESTIONS[0]);
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function askAssistant(nextQuestion = question) {
    const cleanQuestion = String(nextQuestion || '').trim();
    if (!cleanQuestion || !deviceId) return;

    const history = messages.slice(-6).map((message) => ({
      role: message.role,
      content: message.content
    }));
    const userMessage = { role: 'user', content: cleanQuestion };

    setMessages((current) => [...current, userMessage]);
    setQuestion('');
    setLoading(true);
    setError('');
    showLoadingAlert('Consultando asistente', 'Revisando el animal seleccionado y su ventana de datos...');

    try {
      let payload;

      if (deviceId && typeof api.assistant === 'function') {
        try {
          payload = await api.assistant(deviceId, {
            question: cleanQuestion,
            limit: historyLimit,
            model,
            history
          });
        } catch (routeError) {
          if (routeError.status !== 404) {
            throw routeError;
          }
        }
      }

      if (!payload) {
        payload = await api.assistantGlobal({
          question: cleanQuestion,
          limit: historyLimit,
          deviceId,
          model,
          history
        });
      }

      closeLoadingAlert();
      setMessages((current) => [
        ...current,
        {
          role: 'assistant',
          content: payload?.assistant?.answer || 'No se genero respuesta.',
          provider: payload?.assistant?.provider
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
    <article className="assistant-card analysis-chat-card">
      <div className="section-heading">
        <div>
          <span>Chat de analisis</span>
          <strong>{deviceLabel || deviceId || 'Sin animal seleccionado'}</strong>
        </div>
        <FontAwesomeIcon icon={faRobot} />
      </div>

      <div className="assistant-context">
        <span>Contexto</span>
        <strong>{deviceId ? `Ventana activa / ${model || 'modelo API'}` : 'Selecciona un animal'}</strong>
      </div>

      <div className="quick-questions">
        {QUICK_QUESTIONS.map((quickQuestion) => (
          <button
            className="ghost-button"
            disabled={loading || !deviceId}
            key={quickQuestion}
            onClick={() => askAssistant(quickQuestion)}
            type="button"
          >
            {quickQuestion}
          </button>
        ))}
      </div>

      <div className="chat-log inline">
        {messages.length ? messages.map((message, index) => (
          <div className={`chat-message role-${message.role}`} key={`${message.role}-${index}`}>
            <span>{message.role === 'user' ? 'Tu' : 'Asistente'}</span>
            <p>{message.content}</p>
          </div>
        )) : (
          <div className="chat-empty">Pregunta sobre el estado, la prediccion, la anomalia o la accion preventiva.</div>
        )}
      </div>

      {error ? <div className="assistant-error">{error}</div> : null}

      <form className="assistant-form" onSubmit={handleSubmit}>
        <input
          aria-label="Pregunta de analisis"
          disabled={loading || !deviceId}
          onChange={(event) => setQuestion(event.target.value)}
          value={question}
        />
        <button className="primary-button" disabled={loading || !question.trim() || !deviceId} type="submit">
          <FontAwesomeIcon icon={faPaperPlane} />
          {loading ? 'Consultando' : 'Enviar'}
        </button>
      </form>
    </article>
  );
}
