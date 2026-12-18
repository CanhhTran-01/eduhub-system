import type {
  ClassScheduleResponse,
  RegisteredClassResponse,
  ScheduleOptionClassResponse,
  StudentRegistrationPageResponse,
  StudentRegistrationScheduleOptionsResponse,
} from "../src/services/api/backendContract";

export const newRegistrationPeriod: StudentRegistrationPageResponse = {
  status: "PREVIEW",
  semester: {
    semesterId: 77,
    semesterName: "Học kì 2 năm học 2026-2027",
    registrationStart: "2027-01-07",
    registrationEnd: "2027-01-14",
  },
  registeredCredits: 0,
  minimumCredits: 4,
  maximumCredits: 6,
  warnings: [
    "Cảnh báo BE: cần cập nhật hồ sơ học vụ.",
    "Tổng tín chỉ đã đăng ký: 0; chưa đạt mức tối thiểu 4.",
  ],
  scope: { firstSupportedAdmissionYear: 2020, notice: "Phạm vi kiểm thử." },
  neededSubjects: [],
  advanceSubjects: [],
  enrollments: [],
};

export const savedEnrollment: RegisteredClassResponse = {
  enrollmentId: 501,
  subjectId: 21,
  subjectCode: "CS201",
  subjectName: "Cấu trúc dữ liệu",
  moduleClassId: 41,
  moduleClassCode: "CS201.01",
  credits: 3,
  lecturerName: "Nguyễn Minh Anh",
};

export const closedRegistrationPeriod: StudentRegistrationPageResponse = {
  ...newRegistrationPeriod,
  status: "CLOSED",
  semester: {
    semesterId: 76,
    semesterName: "Học kì 1 năm học 2026-2027",
    registrationStart: "2026-08-04",
    registrationEnd: "2026-08-12",
  },
  registeredCredits: 7,
  warnings: [],
  enrollments: [
    savedEnrollment,
    {
      ...savedEnrollment,
      enrollmentId: 502,
      subjectId: 22,
      subjectCode: "CS410",
      subjectName: "An toàn thông tin",
      moduleClassId: 43,
      moduleClassCode: "CS410.01",
      credits: 4,
      lecturerName: null,
    },
  ],
};

export const openRegistrationPeriod: StudentRegistrationPageResponse = {
  ...newRegistrationPeriod,
  status: "OPEN",
  neededSubjects: [
    {
      subjectId: 21,
      subjectCode: "CS201",
      subjectName: "Cấu trúc dữ liệu",
      credits: 3,
      subjectType: "REQUIRED",
      prerequisitesMet: true,
      missingPrerequisites: [],
      classes: [
        {
          moduleClassId: 41,
          moduleClassCode: "CS201.01",
          lecturerName: "Nguyễn Minh Anh",
          remainingSeats: 6,
          enrollmentId: null,
        },
        {
          moduleClassId: 42,
          moduleClassCode: "CS201.02",
          lecturerName: null,
          remainingSeats: 0,
          enrollmentId: null,
        },
      ],
    },
  ],
};

function schedule(
  id: number,
  moduleClassId: number,
  dayOfWeek: number,
  lessonOrderStart: number,
  lessonOrderEnd: number,
  startDate: string,
  endDate = startDate,
): ClassScheduleResponse {
  return {
    id,
    moduleClassId,
    dayOfWeek,
    lessonOrderStart,
    lessonOrderEnd,
    startDate,
    endDate,
    roomId: 93,
    roomCode: "CS1-A3-205",
    buildingCode: "A3",
    roomNumber: "205",
    shift: null,
    startTime: null,
    endTime: null,
  };
}

function planClass(
  moduleClassId: number,
  moduleClassCode: string,
  remainingSeats: number,
  schedules: ClassScheduleResponse[],
): ScheduleOptionClassResponse {
  return { moduleClassId, moduleClassCode, remainingSeats, schedules };
}

export const registrationScheduleOptions: StudentRegistrationScheduleOptionsResponse =
  {
    semesterId: 77,
    minimumCredits: 4,
    maximumCredits: 6,
    neededSubjects: [
      {
        subjectId: 21,
        subjectCode: "CS201",
        subjectName: "Cấu trúc dữ liệu",
        credits: 3,
        classes: [
          planClass(41, "CS201.01", 6, [
            schedule(1, 41, 2, 1, 3, "2027-02-01", "2027-02-15"),
            schedule(2, 41, 5, 7, 9, "2027-02-04"),
          ]),
          planClass(42, "CS201.02", 0, [
            schedule(3, 42, 2, 1, 3, "2027-03-01"),
          ]),
        ],
      },
    ],
    advanceSubjects: [
      {
        subjectId: 22,
        subjectCode: "CS410",
        subjectName: "An toàn thông tin",
        credits: 4,
        classes: [
          planClass(43, "CS410.01", 8, [
            schedule(4, 43, 2, 3, 5, "2027-02-15"),
          ]),
          planClass(44, "CS410.02", 8, [
            schedule(5, 44, 2, 4, 6, "2027-02-08"),
          ]),
        ],
      },
    ],
  };
