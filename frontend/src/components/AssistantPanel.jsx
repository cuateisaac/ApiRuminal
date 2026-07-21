import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faPaperPlane, faRobot, faXmark } from '@fortawesome/free-solid-svg-icons';
import { useState } from 'react';
import { closeLoadingAlert, showErrorAlert, showLoadingAlert } from '../lib/alerts';

const QUICK_QUESTIONS = [
  'Que animales requieren revision?',
  'Que anomalias estan pendientes de etiquetar?',
  'Como esta el dataset de IA?'
];

export function AssistantPanel({ api, deviceId, historyLimit, model, open, onClose, onToggle }) {
  const [question, setQuestion] = useState(QUICK_QUESTIONS[0]);
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function askAssistant(nextQuestion = question) {
    const cleanQuestion = String(nextQuestion || '').trim();
    if (!cleanQuestion) return;

    const history = messages.slice(-6).map((message) => ({
      role: message.role,
      content: message.content
    }));
    const userMessage = { role: 'user', content: cleanQuestion };

    setMessages((current) => [...current, userMessage]);
    setQuestion('');
    setLoading(true);
    setError('');
    showLoadingAlert('Consultando asistente', 'Revisando datos del hato, modelos y anomalias...');

    try {
      let payload;

      try {
        payload = await api.assistantGlobal({
          question: cleanQuestion,
          limit: historyLimit,
          deviceId: deviceId || undefined,
          model,
          history
        });
      } catch (routeError) {
        if (routeError.status !== 404 || !deviceId) {
          throw routeError;
        }

        payload = await api.assistant(deviceId, {
          question: cleanQuestion,
          limit: historyLimit,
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
    <>
      <button className="assistant-float-button" onClick={onToggle} type="button" aria-label="Abrir asistente IA">
        <FontAwesomeIcon icon={faRobot} />
      </button>

      {open ? (
        <aside className="assistant-drawer" aria-label="Asistente IA">
          <article className="assistant-card">
            <div className="section-heading">
              <div>
                <span>Asistente IA</span>
                <strong>Consulta con datos del hato</strong>
              </div>
              <button className="icon-button" onClick={onClose} type="button" aria-label="Cerrar asistente">
                <FontAwesomeIcon icon={faXmark} />
              </button>
            </div>

            <div className="assistant-context">
              <span>Modelo</span>
              <strong>{model || 'Predeterminado del API'}</strong>
            </div>

            <div className="quick-questions">
              {QUICK_QUESTIONS.map((quickQuestion) => (
                <button
                  className="ghost-button"
                  disabled={loading}
                  key={quickQuestion}
                  onClick={() => askAssistant(quickQuestion)}
                  type="button"
                >
                  {quickQuestion}
                </button>
              ))}
            </div>

            <div className="chat-log">
              {messages.length ? messages.map((message, index) => (
                <div className={`chat-message role-${message.role}`} key={`${message.role}-${index}`}>
                  <span>{message.role === 'user' ? 'Tu' : 'Asistente'}</span>
                  <p>{message.content}</p>
                </div>
              )) : (
                <div className="chat-empty">Pregunta sobre animales, anomalias, modelos o entrenamiento.</div>
              )}
            </div>

            {error ? <div className="assistant-error">{error}</div> : null}

            <form className="assistant-form" onSubmit={handleSubmit}>
              <input
                aria-label="Pregunta al asistente"
                disabled={loading}
                onChange={(event) => setQuestion(event.target.value)}
                value={question}
              />
              <button className="primary-button" disabled={loading || !question.trim()} type="submit">
                <FontAwesomeIcon icon={faPaperPlane} />
                {loading ? 'Consultando' : 'Enviar'}
              </button>
            </form>
          </article>
        </aside>
      ) : null}
    </>
  );
}
