import { EmptyState } from '../components/ui/EmptyState';

export default function FocusPage() {
  return (
    <section className="page">
      <header className="page-header">
        <h1>Focus Mode</h1>
        <p>Pomodoro focus sessions linked to your study plan.</p>
      </header>
      <EmptyState
        title="Timer coming soon"
        message="The timestamp-based focus timer is coming in a later implementation phase."
      />
    </section>
  );
}
