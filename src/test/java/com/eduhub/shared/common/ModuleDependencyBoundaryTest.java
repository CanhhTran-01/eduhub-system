package com.eduhub.shared.common;

import static com.tngtech.archunit.core.domain.JavaClass.Predicates.resideInAPackage;
import static com.tngtech.archunit.core.domain.JavaClass.Predicates.resideInAnyPackage;
import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.classes;

import com.eduhub.EduHubApplication;
import com.eduhub.shared.systemconfig.application.service.SystemConfigService;
import com.tngtech.archunit.base.DescribedPredicate;
import com.tngtech.archunit.core.domain.JavaClass;
import com.tngtech.archunit.core.importer.ClassFileImporter;
import com.tngtech.archunit.core.importer.ImportOption;
import com.tngtech.archunit.lang.ArchCondition;
import com.tngtech.archunit.lang.ConditionEvents;
import com.tngtech.archunit.lang.SimpleConditionEvent;
import org.junit.jupiter.api.Test;
import org.springframework.stereotype.Repository;
import org.springframework.stereotype.Service;

class ModuleDependencyBoundaryTest {
    private static final String BASE_PACKAGE = EduHubApplication.class.getPackageName();
    private static final String SYSTEM_CONFIG_PACKAGE = BASE_PACKAGE + ".shared.systemconfig";
    private static final DescribedPredicate<JavaClass> PROJECT_CLASSES = resideInAPackage(BASE_PACKAGE + "..");
    private static final DescribedPredicate<JavaClass> INTERNAL_TYPES = resideInAnyPackage(
                    BASE_PACKAGE + "..repository..",
                    BASE_PACKAGE + "..application.service..",
                    BASE_PACKAGE + "..application.facade.impl..")
            .or(DescribedPredicate.describe(
                    "là repository hoặc service của Spring",
                    javaClass -> javaClass.isAssignableTo(org.springframework.data.repository.Repository.class)
                            || javaClass.isAnnotatedWith(Repository.class)
                            || javaClass.isAnnotatedWith(Service.class)));

    @Test
    void onlyOwningModulesCanUseInternalTypes() {
        // Kiểm tra phụ thuộc trong bytecode production, gồm kiểu field, chữ ký method và lời gọi.
        var productionClasses = new ClassFileImporter()
                .withImportOption(ImportOption.Predefined.DO_NOT_INCLUDE_TESTS)
                .importPackages(BASE_PACKAGE);
        classes()
                .that(PROJECT_CLASSES.and(INTERNAL_TYPES))
                .and()
                // Các module dùng chung SystemConfigService qua ngoại lệ cấu hình đã chốt.
                .doNotHaveFullyQualifiedName(SystemConfigService.class.getName())
                .should(new ArchCondition<JavaClass>("chỉ được dùng trong module sở hữu") {
                    @Override
                    public void check(JavaClass internalType, ConditionEvents events) {
                        String targetModule = owningModule(internalType);
                        for (var dependency : internalType.getDirectDependenciesToSelf()) {
                            var consumer = dependency.getOriginClass();
                            if (PROJECT_CLASSES.test(consumer) && !targetModule.equals(owningModule(consumer))) {
                                events.add(SimpleConditionEvent.violated(dependency, dependency.getDescription()));
                            }
                        }
                    }
                })
                .check(productionClasses);
    }

    private static String owningModule(JavaClass javaClass) {
        String packageName = javaClass.getPackageName();
        // Phần cấu hình dùng chung sở hữu repository và nghiệp vụ quản trị riêng trong shared.
        if (packageName.startsWith(SYSTEM_CONFIG_PACKAGE + ".") || packageName.equals(SYSTEM_CONFIG_PACKAGE)) {
            return SYSTEM_CONFIG_PACKAGE;
        }
        int modulePackageEnd = packageName.indexOf('.', BASE_PACKAGE.length() + 1);
        return modulePackageEnd == -1 ? packageName : packageName.substring(0, modulePackageEnd);
    }
}
