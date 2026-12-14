import { useEffect, useReducer, useState } from 'react'
import Setup from './components/Setup.jsx'
import Debate from './components/Debate.jsx'
import { DEFAULT_MODEL_CONFIG } from './constants/models.js'
import { DEFAULT_MODERATOR_PERSONA, FIGURE_COLORS } from './constants/defaultPersonas.js'
import { makeSessionId, toSessionFile, saveSession } from './lib/sessions.js'

function makeId() {
  return Math.random().toString(36).slice(2)
}

const initialModerator = {
  id: 'moderator',
  name: 'Moderator',
  persona: DEFAULT_MODERATOR_PERSONA,
  color: '#64748b',
  isPublicFigure: false,
  sourceUrls: [],
}

const initialState = {
  screen: 'setup',
  topic: '',
  figures: [initialModerator],
  turns: [],
  currentSpeakerId: null,
  isRunning: false,
  isLoading: false,
  turnMode: 'moderated',
  modelConfig: DEFAULT_MODEL_CONFIG,
  pendingTurn: null, // { figureId, text, framingNote } awaiting user confirm
  pendingError: null, // error message for last turn attempt
  runCountText: '1', // the "turns" field next to the run button, kept for the session
  reviewEach: false, // pause at each turn's review dialog during a multi-turn run
  sessionId: null, // the saved debate's id (and file name) while a debate is open
  sessionCreatedAt: null,
}

export function reducer(state, action) {
  switch (action.type) {
    case 'SET_TOPIC':
      return { ...state, topic: action.topic }

    case 'SET_RUN_SETTINGS':
      return { ...state, ...action.patch }

    case 'SET_TURN_MODE':
      return { ...state, turnMode: action.mode }

    case 'SET_MODEL_CONFIG':
      return { ...state, modelConfig: action.config }

    case 'ADD_FIGURE': {
      const color = FIGURE_COLORS[state.figures.length % FIGURE_COLORS.length]
      const figure = {
        id: makeId(),
        name: '',
        persona: '',
        color,
        isPublicFigure: false,
        sourceUrls: [],
        ...action.figure,
      }
      return { ...state, figures: [...state.figures, figure] }
    }

    case 'UPDATE_FIGURE': {
      const figures = state.figures.map((f) =>
        f.id === action.id ? { ...f, ...action.patch } : f
      )
      return { ...state, figures }
    }

    case 'REMOVE_FIGURE':
      return { ...state, figures: state.figures.filter((f) => f.id !== action.id) }

    case 'REORDER_FIGURES': {
      // action.ids is ordered list of non-moderator figure ids; moderator stays at index 0
      const moderator = state.figures[0]
      const ordered = action.ids.map((id) => state.figures.find((f) => f.id === id)).filter(Boolean)
      return { ...state, figures: [moderator, ...ordered] }
    }

    case 'UPDATE_MODERATOR':
      return {
        ...state,
        figures: state.figures.map((f) =>
          f.id === 'moderator' ? { ...f, ...action.patch } : f
        ),
      }

    case 'START_DEBATE': {
      const now = action.now ?? new Date()
      return {
        ...state,
        sessionId: makeSessionId(state.topic, now),
        sessionCreatedAt: now.toISOString(),
        screen: 'debate',
        turns: [],
        isRunning: true,
        currentSpeakerId: null,
        pendingTurn: null,
        pendingError: null,
      }
    }

    // Reopens a saved debate where it stopped; action.session is fromSessionFile's result.
    case 'LOAD_SESSION':
      return {
        ...state,
        ...action.session,
        modelConfig: { ...DEFAULT_MODEL_CONFIG, ...action.session.modelConfig },
        screen: 'debate',
        isRunning: true,
        isLoading: false,
        currentSpeakerId: null,
        pendingTurn: null,
        pendingError: null,
      }

    case 'BACK_TO_SETUP':
      return {
        ...state,
        sessionId: null,
        sessionCreatedAt: null,
        screen: 'setup',
        turns: [],
        isRunning: false,
        isLoading: false,
        currentSpeakerId: null,
        pendingTurn: null,
        pendingError: null,
      }

    case 'SET_LOADING':
      return { ...state, isLoading: action.value }

    case 'SET_CURRENT_SPEAKER':
      return { ...state, currentSpeakerId: action.id }

    case 'SET_PENDING_TURN':
      return { ...state, pendingTurn: action.turn, pendingError: null }

    case 'SET_PENDING_ERROR':
      return { ...state, pendingError: action.error, isLoading: false }

    case 'COMMIT_TURN': {
      const turn = {
        figureId: action.figureId,
        text: action.text,
        framingNote: action.framingNote ?? '',
        wasOverridden: action.wasOverridden,
        timestamp: new Date().toISOString(),
        isModerator: action.isModerator ?? false,
        ...(action.model && { model: action.model }),
      }
      return {
        ...state,
        turns: [...state.turns, turn],
        pendingTurn: null,
        isLoading: false,
      }
    }

    case 'INJECT_TOPIC': {
      const moderator = state.figures[0]
      const turn = {
        figureId: moderator.id,
        text: action.text,
        wasOverridden: false,
        timestamp: new Date().toISOString(),
        isModerator: true,
      }
      return { ...state, turns: [...state.turns, turn] }
    }

    case 'CANCEL_PENDING':
      return { ...state, pendingTurn: null, isLoading: false }

    default:
      return state
  }
}

// Saves the open debate to sessions/<id>.json after each change, at most
// twice a second. Returns { state: 'saved' | 'error', id, message? } or null.
function useAutosave(state) {
  const [status, setStatus] = useState(null)
  const { screen, sessionId, topic, figures, turns, turnMode, modelConfig } = state

  useEffect(() => {
    if (screen !== 'debate' || !sessionId) return undefined
    const timer = setTimeout(() => {
      saveSession(toSessionFile(state))
        .then(() => setStatus({ state: 'saved', id: sessionId }))
        .catch((e) => setStatus({ state: 'error', id: sessionId, message: e.message }))
    }, 500)
    return () => clearTimeout(timer)
    // Only the saved parts of the state trigger a save.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screen, sessionId, topic, figures, turns, turnMode, modelConfig])

  return status?.id === sessionId ? status : null
}

export default function App() {
  const [state, dispatch] = useReducer(reducer, initialState)
  const saveStatus = useAutosave(state)

  if (state.screen === 'setup') {
    return <Setup state={state} dispatch={dispatch} />
  }
  return <Debate state={state} dispatch={dispatch} saveStatus={saveStatus} />
}
