import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';

import { useAuth } from '../../auth/AuthContext';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorMessage } from '../../components/ui/ErrorMessage';
import { deleteCourse, listCourses, type DeleteCourseResult } from '../../services/courseRepository';
import type { StoredCourse } from '../../services/courseRepository';

export default function CoursesPage() {
  const { user } = useAuth();
  const [courses, setCourses] = useState<StoredCourse[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [pendingDelete, setPendingDelete] = useState<StoredCourse | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteFailure, setDeleteFailure] = useState<string | null>(null);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);

  // Refresh the listing on mount; also surface the deletion-success notice
  // set by the detail page when navigating back after a successful delete.
  useEffect(() => {
    let cancelled = false;
    if (!user) return;
    const noticeRaw = sessionStorage.getItem('learnflow-course-deleted');
    if (noticeRaw) {
      try {
        const notice = JSON.parse(noticeRaw) as { title: string; at: number };
        setSuccessNotice(`"${notice.title}" was deleted.`);
      } catch {
        setSuccessNotice('The course was deleted.');
      }
      sessionStorage.removeItem('learnflow-course-deleted');
    }
    setLoading(true);
    listCourses(user.uid)
      .then((result) => {
        if (!cancelled) setCourses(result);
      })
      .catch(() => {
        if (!cancelled) setError('Your courses could not be loaded. Check your connection and try again.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [user]);

  const handleDeleteFromList = async () => {
    if (!user || !pendingDelete || deleting) return; // duplicate-click guard
    setDeleting(true);
    setDeleteFailure(null);
    try {
      const result: DeleteCourseResult = await deleteCourse(user.uid, pendingDelete.id);
      if (result.complete) {
        setCourses((current) => (current ? current.filter((c) => c.id !== pendingDelete.id) : current));
        setSuccessNotice(`"${pendingDelete.title}" was deleted.`);
        setPendingDelete(null);
      } else {
        setDeleteFailure(
          `The course was only partially deleted (failed: ${result.failedKinds.join(', ')}). You can retry safely.`,
        );
      }
    } catch (e) {
      setDeleteFailure(
        e instanceof Error && e.message ? `The course could not be deleted: ${e.message}` : 'The course could not be deleted. Please try again.',
      );
    } finally {
      setDeleting(false);
    }
  };

  return (
    <section className="page">
      <header className="page-header page-header-actions">
        <div>
          <h1>My Courses</h1>
          <p>Courses you have created or imported.</p>
        </div>
        <Link to="/courses/new" className="btn btn-primary">Add a course</Link>
      </header>

      {successNotice && (
        <div className="state state-notice" role="status">
          <p>{successNotice}</p>
        </div>
      )}

      {error && <ErrorMessage message={error} onRetry={() => setError(null)} />}

      {loading && <div className="state" role="status">Loading your courses…</div>}

      {!loading && !error && courses !== null && courses.length === 0 && (
        <EmptyState
          title="No courses yet"
          message="Create your first course manually, paste a syllabus, or import a PDF outline."
          action={<Link to="/courses/new" className="btn btn-primary">Add a course</Link>}
        />
      )}

      {!loading && courses !== null && courses.length > 0 && (
        <ul className="course-list">
          {courses.map((course) => (
            <li key={course.id} className="course-card glass-container">
              <div className="course-card-main">
                <h2>{course.title}</h2>
                <p className="muted course-card-provider">
                  {course.provider ?? 'No provider set'}
                </p>
              </div>
              <div className="course-card-meta">
                {course.estimatedTotalMinutes !== null && (
                  <span>{Math.round(course.estimatedTotalMinutes / 60)} h est.</span>
                )}
                <span
                  className={`chip ${course.importStatus === 'confirmed' ? 'chip-ok' : 'chip-draft'}`}
                >
                  {course.importStatus === 'confirmed' ? 'Confirmed' : 'Draft'}
                </span>
                <Link to={`/courses/${course.id}`} className="btn btn-secondary">Open</Link>
                <button
                  type="button"
                  className="btn btn-ghost delete-course-btn"
                  aria-label={`Delete ${course.title}`}
                  onClick={() => setPendingDelete(course)}
                  disabled={deleting}
                >
                  <span className="delete-icon" aria-hidden="true">🗑</span>
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {pendingDelete && (
        <ConfirmDialog
          title="Delete course?"
          confirmLabel="Delete Course"
          onConfirm={handleDeleteFromList}
          onCancel={() => !deleting && setPendingDelete(null)}
          busy={deleting}
        >
          <p>
            You are about to delete <strong>{pendingDelete.title}</strong>.
          </p>
          <p>
            Deleting this course permanently removes the course, its modules
            and tasks, and any study blocks or focus sessions linked to it.
          </p>
          <p className="form-error" role="note">This operation cannot be undone.</p>
        </ConfirmDialog>
      )}

      {deleteFailure && (
        <ErrorMessage
          title="Deletion did not complete"
          message={deleteFailure}
          onRetry={() => setDeleteFailure(null)}
        />
      )}
    </section>
  );
}
