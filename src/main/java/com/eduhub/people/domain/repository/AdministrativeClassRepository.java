package com.eduhub.people.domain.repository;

import com.eduhub.curriculum.domain.enums.TrainingType;
import com.eduhub.people.domain.model.AdministrativeClass;
import jakarta.persistence.LockModeType;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface AdministrativeClassRepository extends JpaRepository<AdministrativeClass, Long> {
    List<AdministrativeClass> findByMajorIdAndCohort_IdOrderById(Long majorId, Long cohortId);

    boolean existsByCohort_Id(Long cohortId);

    @EntityGraph(attributePaths = "cohort")
    List<AdministrativeClass> findByMajorIdAndCohort_CohortCodeIgnoreCaseAndTrainingTypeAndDeletedFalse(
            Long majorId, String cohortCode, TrainingType trainingType);

    @EntityGraph(attributePaths = "cohort")
    Optional<AdministrativeClass> findByIdAndDeletedFalse(Long id);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @EntityGraph(attributePaths = "cohort")
    @Query("select administrativeClass from AdministrativeClass administrativeClass "
            + "where administrativeClass.id = :id and administrativeClass.deleted = false")
    Optional<AdministrativeClass> findByIdForStudentCodeUpdate(@Param("id") Long id);
}
