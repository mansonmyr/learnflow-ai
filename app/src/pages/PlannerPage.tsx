import { EmptyState } from '../components/ui/EmptyState';

export default function PlannerPage() {
  return (
    <section className="page">
      <header className="page-header">
        <h1>Study Planner</h1>
        <p>Your weekly study plan and availability.</p>
      </header>
      <EmptyState
        title="No plan yet"
        message="Availability settings and deterministic plan generation are coming in the next implementation phase."
      />
    </section>
  );
}
