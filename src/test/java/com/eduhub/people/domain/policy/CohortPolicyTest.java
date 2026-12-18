package com.eduhub.people.domain.policy;

import static org.assertj.core.api.Assertions.*;

import com.eduhub.people.application.exception.ProfileCreationException;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

class CohortPolicyTest {
    @ParameterizedTest
    @CsvSource({"1,K1", "8,K8", "20,K20", "99,K99"})
    void generatesUnpaddedCohortCodes(int sequence, String expectedCode) {
        assertThat(CohortPolicy.generateCohortCode(sequence)).isEqualTo(expectedCode);
    }

    @ParameterizedTest
    @ValueSource(ints = {-1, 0, 100})
    void rejectsSequencesOutsideTheAgreedRange(int sequence) {
        assertThatThrownBy(() -> CohortPolicy.generateCohortCode(sequence))
                .isInstanceOf(ProfileCreationException.class);
    }
}
