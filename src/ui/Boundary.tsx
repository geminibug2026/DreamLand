// 안전망: 안쪽 화면이 그리다 오류를 내도 앱 전체가 빈 화면으로 죽지 않게, 그 칸만 대신 보여 줄 것으로 바꾼다
import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props { children?: ReactNode; fallback: (err: Error, retry: () => void) => ReactNode; label?: string; resetKey?: unknown }
interface State { err: Error | null; key: unknown }
export class Boundary extends Component<Props, State> {
  state: State = { err: null, key: this.props.resetKey };
  static getDerivedStateFromError(err: unknown): Partial<State> { return { err: err instanceof Error ? err : new Error(String(err)) }; }
  // 같은 자리에 다른 것을 그리라고 하면(다른 화면 · 고친 메시지) 다시 시도한다
  static getDerivedStateFromProps(p: Props, s: State): Partial<State> | null { return p.resetKey !== s.key ? { key: p.resetKey, err: null } : null; }
  componentDidCatch(err: Error, info: ErrorInfo) { console.error(`[${this.props.label || '화면'}] 그리다 오류`, err, info.componentStack); }
  render() { return this.state.err ? this.props.fallback(this.state.err, () => this.setState({ err: null })) : this.props.children; }
}
