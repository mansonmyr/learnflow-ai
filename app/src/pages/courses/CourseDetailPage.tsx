import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';

import { useAuth } from '../../auth/AuthContext';
import { ErrorMessage } from '../../components/ui/ErrorMessage';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { deleteCourse, loadCourse, type DeleteCourseResult, type StoredCourse, type StoredModule, type StoredTask } from '../../services/courseRepository';

export default function CourseDetailPage() {
  const { courseId } = useParams<{ courseId: string }>();
  const { user } = useAuth();
  const navigate = useNavigate();

  const [course, setCourse] = useState<StoredCourse | null>(null);
  const [modules, setModules] = useState<StoredModule[]>([]);
  const [tasks, setTasks] = useState<StoredTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteResult, setDeleteResult] = useState<DeleteCourseResult | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (!user || !courseId) return;
    setLoading(true);
    loadCourse(user.uid, courseId)
      .then((data) => {
        if (cancelled) return;
        if (!data) {
          setError('This course could not be found.');
          return;
        }
        setCourse(data.course);
        setModules(data.modules);
        setTasks(data.tasks);
      })
      .catch(() => {
        if (!cancelled) setError('This course could not be loaded. Check your connection and try again.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [user, courseId]);

  const handleDelete = async () => {
    if (!user || !courseId || deleting) return; // duplicate-click guard
    setDeleting(true);
    setError(null);
    try {
      const result = await deleteCourse(user.uid, courseId);
      if (result.complete) {
        // Success: notify via session flag consumed by the listing page,
        // then navigate back (the listing re-reads on mount).
        sessionStorage.setItem(
          'learnflow-course-deleted',
          JSON.stringify({ title: course?.title ?? 'Course', at: Date.now() }),
        );
        navigate('/courses', { replace: true });
      } else {
        // Partial failure: stay here, report honestly, allow safe retry.
        setDeleteResult(result);
        setError(
          `The course was only partially deleted (failed: ${result.failedKinds.join(', ')}). The deletion can be retried safely.`,
        );
        setDeleting(false);
      }
    } catch (e) {
      setError(
        e instanceof Error && e.message
          ? `The course could not be deleted: ${e.message}`
          : 'The course could not be deleted. Please try again.',
      );
      setDeleting(false);
    }
  };

  if (loading) {
    return (
      <section className="page">
        <div className="state" role="status">Loading the course…</div>
      </section>
    );
  }

  if (error && !course) {
    return (
      <section className="page">
        <ErrorMessage message={error} />
        <Link to="/courses" className="btn btn-secondary">Back to my courses</Link>
      </section>
    );
  }

  if (!course) return null;

  const totalTasks = tasks.length;
  const completedTasks = tasks.filter((t) => t.status === 'completed').length;

  return (
    <section className="page">
      <header className="page-header page-header-actions">
        <div>
          <h1>{course.title}</h1>
          <p>
            {course.provider ?? 'No provider set'}
            {course.importStatus === 'draft' && ' · Draft — not yet confirmed'}
          </p>
        </div>
        <div className="intake-actions">
          <Link to="/planner" className="btn btn-primary">Plan in Study Planner</Link>
          <Link to={`/courses/${courseId}/edit`} className="btn btn-secondary">Edit course</Link>
        </div>
      </header>

      {error && <ErrorMessage message={error} />}

      <div className="dashboard-grid">
        <div className="card glass-surface">
          <h2>Progress</h2>
          <p className="stat-big">
            {completedTasks} / {totalTasks}
          </p>
          <p className="muted">tasks completed</p>
        </div>
        <div className="card glass-surface">
          <h2>Estimated study time</h2>
          <p className="stat-big">
            {course.estimatedTotalMinutes !== null
              ? `${Math.round(course.estimatedTotalMinutes / 60)} h`
              : '—'}
          </p>
          <p className="muted">
            {course.estimatedTotalMinutes !== null ? 'total estimated' : 'no estimate yet'}
          </p>
        </div>
        <div className="card glass-surface">
          <h2>Timeline</h2>
          <dl className="detail-list">
            <div>
              <dt>Starts</dt>
              <dd>{course.startDate ?? '—'}</dd>
            </div>
            <div>
              <dt>Ends</dt>
              <dd>{course.endDate ?? course.targetCompletionDate ?? '—'}</dd>
            </div>
          </dl>
        </div>
      </div>

      {course.description && (
        <div className="card solid-surface">
          <h2>Description</h2>
          <p>{course.description}</p>
        </div>
      )}

      {course.sourceUrl && (
        <p className="muted source-ref">
          Source:{' '}
          <a href={course.sourceUrl} target="_blank" rel="noreferrer noopener">
            {course.sourceUrl}
          </a>
          {course.githubMetadata && (
            <>
              {' '}· Branch: <code>{course.githubMetadata.branch}</code> · Commit:{' '}
              <code>{course.githubMetadata.commitSha.slice(0, 7)}</code>
            </>
          )}
          {course.sourceLicense && <> · Licence: {course.sourceLicense}</>}
          {!course.githubMetadata && ' (saved as a reference — LearnFlow did not retrieve this page)'}
        </p>
      )}
      {course.sourceAttribution && (
        <p className="muted source-ref">{course.sourceAttribution}</p>
      )}

      <div className="modules-header">
        <h2>Modules</h2>
      </div>

      {modules.length === 0 && <p className="muted">No modules recorded.</p>}

      {modules.map((mod, index) => {
        const modTasks = tasks.filter((t) => t.moduleId === mod.id);
        return (
          <fieldset key={mod.id} className="module-editor solid-surface">
            <legend>Module {index + 1}</legend>
            <h3>{mod.title}</h3>
            {mod.estimatedMinutes !== null && (
              <p className="muted">{mod.estimatedMinutes} minutes estimated</p>
            )}
            <ul className="task-view-list">
              {modTasks.map((task) => (
                <li key={task.id}>
                  <span className="task-view-title">
                    {task.sourceUrl ? (
                      <a href={task.sourceUrl} target="_blank" rel="noreferrer noopener">
                        {task.title}
                      </a>
                    ) : (
                      task.title
                    )}
                  </span>
                  <span className="task-view-meta muted">
                    {task.estimatedMinutes !== null ? `${task.estimatedMinutes} min` : 'no estimate'}
                    {task.dueDate ? ` · due ${task.dueDate}` : ''}
                    {task.status === 'completed' ? ' · completed' : ''}
                  </span>
                </li>
              ))}
              {modTasks.length === 0 && <li className="muted">No tasks recorded.</li>}
            </ul>
          </fieldset>
        );
      })}

      <div className="danger-zone">
        <button
          type="button"
          className="btn btn-ghost delete-course-btn"
          onClick={() => setConfirmDelete(true)}
          disabled={deleting}
        >
          <span className="delete-icon" aria-hidden="true">🗑</span> Delete course
        </button>
      </div>

      {confirmDelete && course && (
        <ConfirmDialog
          title="Delete course?"
          confirmLabel="Delete Course"
          onConfirm={handleDelete}
          onCancel={() => !deleting && setConfirmDelete(false)}
          busy={deleting}
        >
          <p>
            You are about to delete <strong>{course.title}</strong>.
          </p>
          <p>
            Deleting this course permanently removes the course, its modules
            and tasks, and any study blocks or focus sessions linked to it.
          </p>
          <p className="form-error" role="note">
            This operation cannot be undone.
          </p>
          {deleteResult && (
            <p className="muted">
              Previous attempt deleted {deleteResult.deleted.tasks} tasks and{' '}
              {deleteResult.deleted.modules} modules but did not complete.
              Retrying is safe.
            </p>
          )}
        </ConfirmDialog>
      )}
    </section>
  );
}
