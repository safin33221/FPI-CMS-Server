import { prisma } from "../lib/prisma.js";

interface SubjectDef {
    code: string;
    name: string;
    theoryPeriods: number;
    practicalPeriods: number;
    credit: number;
    ownerDept: string; // Department code
}

// Authentic BTEB Diploma in Engineering (Probidhan-2022) Subject Catalog
// Formula: totalMarks = credit * 50, theoryMarks = theoryPeriods * 50, practicalMarks = totalMarks - theoryMarks
const SUBJECTS: SubjectDef[] = [
    // ================= Non-Tech / Related Subjects (NT) =================
    { code: "21011", name: "Engineering Drawing", theoryPeriods: 0, practicalPeriods: 6, credit: 2, ownerDept: "NT" },
    { code: "25711", name: "Bangla-I", theoryPeriods: 2, practicalPeriods: 0, credit: 2, ownerDept: "NT" },
    { code: "25712", name: "English-I", theoryPeriods: 2, practicalPeriods: 0, credit: 2, ownerDept: "NT" },
    { code: "25721", name: "Bangla-II", theoryPeriods: 2, practicalPeriods: 0, credit: 2, ownerDept: "NT" },
    { code: "25722", name: "English-II", theoryPeriods: 2, practicalPeriods: 0, credit: 2, ownerDept: "NT" },
    { code: "25811", name: "Social Science", theoryPeriods: 2, practicalPeriods: 0, credit: 2, ownerDept: "NT" },
    { code: "25812", name: "Physical Education & Life Skills Development", theoryPeriods: 0, practicalPeriods: 3, credit: 1, ownerDept: "NT" },
    { code: "25831", name: "Business Communication", theoryPeriods: 2, practicalPeriods: 0, credit: 2, ownerDept: "NT" },
    { code: "25841", name: "Accounting", theoryPeriods: 2, practicalPeriods: 0, credit: 2, ownerDept: "NT" },
    { code: "25851", name: "Principles of Marketing", theoryPeriods: 2, practicalPeriods: 0, credit: 2, ownerDept: "NT" },
    { code: "25852", name: "Industrial Management", theoryPeriods: 2, practicalPeriods: 0, credit: 2, ownerDept: "NT" },
    { code: "25853", name: "Innovation & Entrepreneurship", theoryPeriods: 2, practicalPeriods: 0, credit: 2, ownerDept: "NT" },
    { code: "25911", name: "Mathematics-I", theoryPeriods: 3, practicalPeriods: 3, credit: 4, ownerDept: "NT" },
    { code: "25912", name: "Physics-I", theoryPeriods: 3, practicalPeriods: 3, credit: 4, ownerDept: "NT" },
    { code: "25913", name: "Chemistry", theoryPeriods: 3, practicalPeriods: 3, credit: 4, ownerDept: "NT" },
    { code: "25921", name: "Mathematics-II", theoryPeriods: 3, practicalPeriods: 3, credit: 4, ownerDept: "NT" },
    { code: "25922", name: "Physics-II", theoryPeriods: 3, practicalPeriods: 3, credit: 4, ownerDept: "NT" },
    { code: "25931", name: "Mathematics-III", theoryPeriods: 3, practicalPeriods: 3, credit: 4, ownerDept: "NT" },
    { code: "29041", name: "Environmental Studies", theoryPeriods: 2, practicalPeriods: 3, credit: 3, ownerDept: "NT" },

    // ================= Computer Science & Technology (CST - 85) =================
    { code: "28511", name: "Computer Office Application", theoryPeriods: 0, practicalPeriods: 6, credit: 2, ownerDept: "CST" },
    { code: "28521", name: "Python Programming", theoryPeriods: 2, practicalPeriods: 3, credit: 3, ownerDept: "CST" },
    { code: "28522", name: "Computer Graphics Design-I", theoryPeriods: 0, practicalPeriods: 6, credit: 2, ownerDept: "CST" },
    { code: "28531", name: "Application Development Using Python", theoryPeriods: 2, practicalPeriods: 3, credit: 3, ownerDept: "CST" },
    { code: "28532", name: "Computer Graphics Design-II", theoryPeriods: 0, practicalPeriods: 3, credit: 1, ownerDept: "CST" },
    { code: "28533", name: "IT Support Services", theoryPeriods: 2, practicalPeriods: 6, credit: 4, ownerDept: "CST" },
    { code: "28541", name: "Java Programming", theoryPeriods: 2, practicalPeriods: 3, credit: 3, ownerDept: "CST" },
    { code: "28542", name: "Data Structure & Algorithm", theoryPeriods: 2, practicalPeriods: 3, credit: 3, ownerDept: "CST" },
    { code: "28543", name: "Computer Peripherals & Interfacing", theoryPeriods: 3, practicalPeriods: 3, credit: 4, ownerDept: "CST" },
    { code: "28544", name: "Web Design & Development-I", theoryPeriods: 1, practicalPeriods: 6, credit: 3, ownerDept: "CST" },
    { code: "28551", name: "Application Development Using Java", theoryPeriods: 2, practicalPeriods: 3, credit: 3, ownerDept: "CST" },
    { code: "28552", name: "Web Design & Development-II", theoryPeriods: 1, practicalPeriods: 6, credit: 3, ownerDept: "CST" },
    { code: "28553", name: "Computer Architecture & Microprocessor", theoryPeriods: 3, practicalPeriods: 3, credit: 4, ownerDept: "CST" },
    { code: "28554", name: "Data Communication", theoryPeriods: 3, practicalPeriods: 3, credit: 4, ownerDept: "CST" },
    { code: "28555", name: "Operating System", theoryPeriods: 2, practicalPeriods: 3, credit: 3, ownerDept: "CST" },
    { code: "28556", name: "Project Work-I", theoryPeriods: 0, practicalPeriods: 3, credit: 1, ownerDept: "CST" },
    { code: "28561", name: "Database Management System", theoryPeriods: 2, practicalPeriods: 3, credit: 3, ownerDept: "CST" },
    { code: "28562", name: "Computer Networking", theoryPeriods: 2, practicalPeriods: 3, credit: 3, ownerDept: "CST" },
    { code: "28563", name: "Sensor & IoT System", theoryPeriods: 2, practicalPeriods: 3, credit: 3, ownerDept: "CST" },
    { code: "28564", name: "Microcontroller Based System Design & Development", theoryPeriods: 2, practicalPeriods: 6, credit: 4, ownerDept: "CST" },
    { code: "28565", name: "Surveillance Security System", theoryPeriods: 1, practicalPeriods: 3, credit: 2, ownerDept: "CST" },
    { code: "28566", name: "Web Development Project", theoryPeriods: 0, practicalPeriods: 3, credit: 1, ownerDept: "CST" },
    { code: "28567", name: "Programming in C", theoryPeriods: 2, practicalPeriods: 3, credit: 3, ownerDept: "CST" },
    { code: "28571", name: "Digital Marketing Technique", theoryPeriods: 2, practicalPeriods: 3, credit: 3, ownerDept: "CST" },
    { code: "28572", name: "Network Administration & Services", theoryPeriods: 3, practicalPeriods: 3, credit: 4, ownerDept: "CST" },
    { code: "28573", name: "Cyber Security & Ethics", theoryPeriods: 2, practicalPeriods: 3, credit: 3, ownerDept: "CST" },
    { code: "28574", name: "Apps Development Project", theoryPeriods: 1, practicalPeriods: 3, credit: 2, ownerDept: "CST" },
    { code: "28575", name: "Multimedia & Animation", theoryPeriods: 2, practicalPeriods: 3, credit: 3, ownerDept: "CST" },
    { code: "28576", name: "Project Work-II", theoryPeriods: 0, practicalPeriods: 6, credit: 2, ownerDept: "CST" },
    { code: "28581", name: "Industrial Attachment & Project Presentation (CST)", theoryPeriods: 0, practicalPeriods: 36, credit: 12, ownerDept: "CST" },

    // ================= Civil Technology (CVT - 64) =================
    { code: "26411", name: "Civil Engineering Materials", theoryPeriods: 2, practicalPeriods: 3, credit: 3, ownerDept: "CVT" },
    { code: "26421", name: "Civil Engineering Drawing", theoryPeriods: 1, practicalPeriods: 6, credit: 3, ownerDept: "CVT" },
    { code: "26431", name: "Structural Mechanics", theoryPeriods: 2, practicalPeriods: 3, credit: 3, ownerDept: "CVT" },
    { code: "26432", name: "Surveying-I", theoryPeriods: 2, practicalPeriods: 3, credit: 3, ownerDept: "CVT" },
    { code: "26433", name: "Construction Process-I", theoryPeriods: 2, practicalPeriods: 3, credit: 3, ownerDept: "CVT" },
    { code: "26434", name: "Basic Construction Process", theoryPeriods: 2, practicalPeriods: 3, credit: 3, ownerDept: "CVT" },
    { code: "26441", name: "Construction Process-II", theoryPeriods: 2, practicalPeriods: 3, credit: 3, ownerDept: "CVT" },
    { code: "26442", name: "Estimating & Costing-I", theoryPeriods: 2, practicalPeriods: 3, credit: 3, ownerDept: "CVT" },
    { code: "26443", name: "Civil CAD-I", theoryPeriods: 1, practicalPeriods: 3, credit: 2, ownerDept: "CVT" },
    { code: "26444", name: "Surveying-II", theoryPeriods: 2, practicalPeriods: 3, credit: 3, ownerDept: "CVT" },
    { code: "26445", name: "Geotechnical Engineering", theoryPeriods: 2, practicalPeriods: 3, credit: 3, ownerDept: "CVT" },
    { code: "26446", name: "Hydrology", theoryPeriods: 2, practicalPeriods: 3, credit: 3, ownerDept: "CVT" },
    { code: "26447", name: "Basic Estimating & Costing", theoryPeriods: 2, practicalPeriods: 3, credit: 3, ownerDept: "CVT" },
    { code: "26451", name: "Foundation Engineering", theoryPeriods: 2, practicalPeriods: 3, credit: 3, ownerDept: "CVT" },
    { code: "26452", name: "Civil CAD-II", theoryPeriods: 1, practicalPeriods: 6, credit: 3, ownerDept: "CVT" },
    { code: "26453", name: "Surveying-III", theoryPeriods: 2, practicalPeriods: 3, credit: 3, ownerDept: "CVT" },
    { code: "26454", name: "Theory of Structure", theoryPeriods: 2, practicalPeriods: 3, credit: 3, ownerDept: "CVT" },
    { code: "26455", name: "Water Supply Engineering", theoryPeriods: 2, practicalPeriods: 3, credit: 3, ownerDept: "CVT" },
    { code: "26456", name: "Hydraulics", theoryPeriods: 2, practicalPeriods: 3, credit: 3, ownerDept: "CVT" },
    { code: "26457", name: "Water Supply and Sanitary Engineering", theoryPeriods: 3, practicalPeriods: 3, credit: 4, ownerDept: "CVT" },
    { code: "26461", name: "Water Resources Engineering", theoryPeriods: 2, practicalPeriods: 3, credit: 3, ownerDept: "CVT" },
    { code: "26462", name: "Advanced Surveying", theoryPeriods: 2, practicalPeriods: 3, credit: 3, ownerDept: "CVT" },
    { code: "26463", name: "Transportation Engineering-I", theoryPeriods: 2, practicalPeriods: 3, credit: 3, ownerDept: "CVT" },
    { code: "26464", name: "Design of Structure-I", theoryPeriods: 2, practicalPeriods: 3, credit: 3, ownerDept: "CVT" },
    { code: "26471", name: "Civil Engineering Project", theoryPeriods: 0, practicalPeriods: 6, credit: 2, ownerDept: "CVT" },
    { code: "26472", name: "Sanitary Engineering", theoryPeriods: 2, practicalPeriods: 3, credit: 3, ownerDept: "CVT" },
    { code: "26473", name: "Transportation Engineering-II", theoryPeriods: 2, practicalPeriods: 3, credit: 3, ownerDept: "CVT" },
    { code: "26474", name: "Design of Structure-II", theoryPeriods: 2, practicalPeriods: 3, credit: 3, ownerDept: "CVT" },
    { code: "26475", name: "Estimating & Costing-II", theoryPeriods: 2, practicalPeriods: 3, credit: 3, ownerDept: "CVT" },
    { code: "26481", name: "Industrial Attachment & Project Presentation (Civil)", theoryPeriods: 0, practicalPeriods: 36, credit: 12, ownerDept: "CVT" },
    { code: "26521", name: "Wood Workshop Practice", theoryPeriods: 1, practicalPeriods: 3, credit: 2, ownerDept: "CVT" },
    { code: "27821", name: "Basic Surveying", theoryPeriods: 2, practicalPeriods: 3, credit: 3, ownerDept: "CVT" },
    { code: "28861", name: "Advanced Construction", theoryPeriods: 2, practicalPeriods: 3, credit: 3, ownerDept: "CVT" },
    { code: "28863", name: "Steel Structures", theoryPeriods: 2, practicalPeriods: 3, credit: 3, ownerDept: "CVT" },
    { code: "28871", name: "Construction Management & Documentation", theoryPeriods: 2, practicalPeriods: 3, credit: 3, ownerDept: "CVT" },

    // ================= Electrical Technology (ET - 67) & Allied Electronics =================
    { code: "26711", name: "Basic Electricity", theoryPeriods: 3, practicalPeriods: 3, credit: 4, ownerDept: "ET" },
    { code: "26712", name: "Electrical Engineering Materials", theoryPeriods: 2, practicalPeriods: 0, credit: 2, ownerDept: "ET" },
    { code: "26721", name: "Electrical Circuits-I", theoryPeriods: 3, practicalPeriods: 3, credit: 4, ownerDept: "ET" },
    { code: "26722", name: "Electrical Engineering Drawing", theoryPeriods: 1, practicalPeriods: 6, credit: 3, ownerDept: "ET" },
    { code: "26731", name: "Electrical Circuits-II", theoryPeriods: 3, practicalPeriods: 3, credit: 4, ownerDept: "ET" },
    { code: "26732", name: "Electrical Appliances", theoryPeriods: 2, practicalPeriods: 3, credit: 3, ownerDept: "ET" },
    { code: "26741", name: "Electrical Installation, Planning and Estimating", theoryPeriods: 3, practicalPeriods: 3, credit: 4, ownerDept: "ET" },
    { code: "26742", name: "DC Machine", theoryPeriods: 3, practicalPeriods: 3, credit: 4, ownerDept: "ET" },
    { code: "26743", name: "Electrical Engineering Project-I", theoryPeriods: 0, practicalPeriods: 6, credit: 2, ownerDept: "ET" },
    { code: "26751", name: "Generation of Electrical Power", theoryPeriods: 3, practicalPeriods: 3, credit: 4, ownerDept: "ET" },
    { code: "26752", name: "Electrical & Electronic Measurements-I", theoryPeriods: 2, practicalPeriods: 3, credit: 3, ownerDept: "ET" },
    { code: "26753", name: "Testing and Maintenance of Electrical Equipment", theoryPeriods: 2, practicalPeriods: 3, credit: 3, ownerDept: "ET" },
    { code: "26754", name: "Electrical Engineering Project-II", theoryPeriods: 0, practicalPeriods: 6, credit: 2, ownerDept: "ET" },
    { code: "26761", name: "AC Machine-I", theoryPeriods: 3, practicalPeriods: 3, credit: 4, ownerDept: "ET" },
    { code: "26762", name: "Transmission and Distribution of Electrical Power-I", theoryPeriods: 3, practicalPeriods: 3, credit: 4, ownerDept: "ET" },
    { code: "26763", name: "Electrical & Electronic Measurements-II", theoryPeriods: 2, practicalPeriods: 3, credit: 3, ownerDept: "ET" },
    { code: "26771", name: "AC Machine-II", theoryPeriods: 3, practicalPeriods: 3, credit: 4, ownerDept: "ET" },
    { code: "26772", name: "Transmission and Distribution of Electrical Power-II", theoryPeriods: 3, practicalPeriods: 3, credit: 4, ownerDept: "ET" },
    { code: "26773", name: "Switchgear and Protection", theoryPeriods: 3, practicalPeriods: 3, credit: 4, ownerDept: "ET" },
    { code: "26774", name: "Electrical Engineering Project-III", theoryPeriods: 0, practicalPeriods: 6, credit: 2, ownerDept: "ET" },
    { code: "26781", name: "Industrial Attachment & Project Presentation (Electrical)", theoryPeriods: 0, practicalPeriods: 36, credit: 12, ownerDept: "ET" },
    { code: "26811", name: "Basic Electronics", theoryPeriods: 2, practicalPeriods: 3, credit: 3, ownerDept: "ET" },
    { code: "26831", name: "Digital Electronics-I", theoryPeriods: 2, practicalPeriods: 3, credit: 3, ownerDept: "ET" },
    { code: "26833", name: "Industrial Electronics", theoryPeriods: 3, practicalPeriods: 3, credit: 4, ownerDept: "ET" },
    { code: "26841", name: "Digital Electronics-II", theoryPeriods: 2, practicalPeriods: 3, credit: 3, ownerDept: "ET" },
    { code: "26842", name: "Communication Engineering", theoryPeriods: 2, practicalPeriods: 3, credit: 3, ownerDept: "ET" },
    { code: "26845", name: "Digital Electronics", theoryPeriods: 3, practicalPeriods: 3, credit: 4, ownerDept: "ET" },
    { code: "26853", name: "Microprocessor & Microcontroller", theoryPeriods: 3, practicalPeriods: 3, credit: 4, ownerDept: "ET" },
    { code: "26875", name: "Automation Engineering & PLC", theoryPeriods: 3, practicalPeriods: 3, credit: 4, ownerDept: "ET" },

    // ================= Mechanical Technology (MT - 70) =================
    { code: "27011", name: "Basic Workshop Practice", theoryPeriods: 0, practicalPeriods: 3, credit: 1, ownerDept: "MT" },
    { code: "27012", name: "Machine Shop Practice-I", theoryPeriods: 1, practicalPeriods: 6, credit: 3, ownerDept: "MT" },
    { code: "27021", name: "Mechanical Engineering Drawing", theoryPeriods: 1, practicalPeriods: 6, credit: 3, ownerDept: "MT" },
    { code: "27031", name: "Mechanical Engineering Materials", theoryPeriods: 2, practicalPeriods: 0, credit: 2, ownerDept: "MT" },
    { code: "27032", name: "Machine Shop Practice-II", theoryPeriods: 1, practicalPeriods: 6, credit: 3, ownerDept: "MT" },
    { code: "27041", name: "Engineering Mechanics", theoryPeriods: 2, practicalPeriods: 3, credit: 3, ownerDept: "MT" },
    { code: "27042", name: "Machine Shop Practice-III", theoryPeriods: 1, practicalPeriods: 6, credit: 3, ownerDept: "MT" },
    { code: "27043", name: "Metallurgy", theoryPeriods: 2, practicalPeriods: 3, credit: 3, ownerDept: "MT" },
    { code: "27051", name: "Fluid Mechanics & Machineries", theoryPeriods: 3, practicalPeriods: 3, credit: 4, ownerDept: "MT" },
    { code: "27052", name: "Mechanical Estimating & Costing", theoryPeriods: 2, practicalPeriods: 3, credit: 3, ownerDept: "MT" },
    { code: "27053", name: "Advanced Welding-I", theoryPeriods: 2, practicalPeriods: 6, credit: 4, ownerDept: "MT" },
    { code: "27054", name: "Foundry & Pattern Making", theoryPeriods: 2, practicalPeriods: 3, credit: 3, ownerDept: "MT" },
    { code: "27055", name: "Manufacturing Process", theoryPeriods: 2, practicalPeriods: 3, credit: 3, ownerDept: "MT" },
    { code: "27061", name: "Strength of Materials", theoryPeriods: 3, practicalPeriods: 3, credit: 4, ownerDept: "MT" },
    { code: "27062", name: "Mechanical Measurement & Metrology", theoryPeriods: 2, practicalPeriods: 3, credit: 3, ownerDept: "MT" },
    { code: "27063", name: "CAD & CAM", theoryPeriods: 2, practicalPeriods: 3, credit: 3, ownerDept: "MT" },
    { code: "27064", name: "Advanced Welding-II", theoryPeriods: 2, practicalPeriods: 3, credit: 3, ownerDept: "MT" },
    { code: "27065", name: "Plant Engineering & Maintenance", theoryPeriods: 2, practicalPeriods: 3, credit: 3, ownerDept: "MT" },
    { code: "27071", name: "Design of Machine Elements", theoryPeriods: 3, practicalPeriods: 3, credit: 4, ownerDept: "MT" },
    { code: "27072", name: "Tool Design", theoryPeriods: 3, practicalPeriods: 3, credit: 4, ownerDept: "MT" },
    { code: "27073", name: "Heat Treatment of Metal", theoryPeriods: 2, practicalPeriods: 3, credit: 3, ownerDept: "MT" },
    { code: "27074", name: "Mechanical Engineering Project", theoryPeriods: 0, practicalPeriods: 6, credit: 2, ownerDept: "MT" },
    { code: "27075", name: "Production Planning & Control", theoryPeriods: 2, practicalPeriods: 3, credit: 3, ownerDept: "MT" },
    { code: "27081", name: "Industrial Attachment & Project Presentation (Mechanical)", theoryPeriods: 0, practicalPeriods: 36, credit: 12, ownerDept: "MT" },
    { code: "27231", name: "RAC Cycles & Components", theoryPeriods: 2, practicalPeriods: 3, credit: 3, ownerDept: "MT" },
    { code: "29231", name: "Mechatronics & PLC", theoryPeriods: 3, practicalPeriods: 3, credit: 4, ownerDept: "MT" },

    // ================= Power Technology (PT - 71) =================
    { code: "27111", name: "Power Engineering Fundamental", theoryPeriods: 2, practicalPeriods: 6, credit: 4, ownerDept: "PT" },
    { code: "27121", name: "Power Equipment Management & Safety", theoryPeriods: 1, practicalPeriods: 3, credit: 2, ownerDept: "PT" },
    { code: "27131", name: "Engineering Thermodynamics", theoryPeriods: 3, practicalPeriods: 3, credit: 4, ownerDept: "PT" },
    { code: "27141", name: "IC Engine Details", theoryPeriods: 2, practicalPeriods: 6, credit: 4, ownerDept: "PT" },
    { code: "27142", name: "Fuels & Lubricants", theoryPeriods: 2, practicalPeriods: 3, credit: 3, ownerDept: "PT" },
    { code: "27143", name: "Boiler Operation & Maintenance", theoryPeriods: 2, practicalPeriods: 3, credit: 3, ownerDept: "PT" },
    { code: "27151", name: "Fundamentals of Hybrid & Electric Vehicle", theoryPeriods: 2, practicalPeriods: 3, credit: 3, ownerDept: "PT" },
    { code: "27152", name: "Power Plant Engineering", theoryPeriods: 2, practicalPeriods: 3, credit: 3, ownerDept: "PT" },
    { code: "27161", name: "Engine Overhauling, Inspection & Testing", theoryPeriods: 2, practicalPeriods: 6, credit: 4, ownerDept: "PT" },
    { code: "27171", name: "Service Station Operation, Estimating & Vehicle Driving", theoryPeriods: 3, practicalPeriods: 3, credit: 4, ownerDept: "PT" },
    { code: "27172", name: "Hybrid & Electric Vehicle", theoryPeriods: 2, practicalPeriods: 3, credit: 3, ownerDept: "PT" },
    { code: "27173", name: "Power Engineering Project", theoryPeriods: 0, practicalPeriods: 6, credit: 2, ownerDept: "PT" },
    { code: "27181", name: "Industrial Attachment & Project Presentation (Power)", theoryPeriods: 0, practicalPeriods: 36, credit: 12, ownerDept: "PT" },
    { code: "26211", name: "Automobile Fundamentals", theoryPeriods: 2, practicalPeriods: 3, credit: 3, ownerDept: "PT" },
    { code: "26241", name: "Automotive Body Building", theoryPeriods: 2, practicalPeriods: 3, credit: 3, ownerDept: "PT" },

    // ================= Architecture Technology (ARCH - 61) =================
    { code: "26111", name: "Creativity and Concept Development", theoryPeriods: 1, practicalPeriods: 3, credit: 2, ownerDept: "ARCH" },
    { code: "26121", name: "Architectural Design-I", theoryPeriods: 2, practicalPeriods: 6, credit: 4, ownerDept: "ARCH" },
    { code: "26131", name: "Architectural Design-II", theoryPeriods: 2, practicalPeriods: 6, credit: 4, ownerDept: "ARCH" },
    { code: "26132", name: "Architectural Graphics", theoryPeriods: 1, practicalPeriods: 6, credit: 3, ownerDept: "ARCH" },
    { code: "26133", name: "Working Drawing-I", theoryPeriods: 0, practicalPeriods: 6, credit: 2, ownerDept: "ARCH" },
    { code: "26134", name: "Climatology", theoryPeriods: 2, practicalPeriods: 0, credit: 2, ownerDept: "ARCH" },
    { code: "26135", name: "Computer Aided Drawing-I", theoryPeriods: 0, practicalPeriods: 6, credit: 2, ownerDept: "ARCH" },
    { code: "26141", name: "Architectural Design-III", theoryPeriods: 2, practicalPeriods: 6, credit: 4, ownerDept: "ARCH" },
    { code: "26142", name: "History of Architecture-I", theoryPeriods: 2, practicalPeriods: 0, credit: 2, ownerDept: "ARCH" },
    { code: "26143", name: "Working Drawing-II", theoryPeriods: 1, practicalPeriods: 6, credit: 3, ownerDept: "ARCH" },
    { code: "26144", name: "Computer Aided Drawing-II", theoryPeriods: 0, practicalPeriods: 6, credit: 2, ownerDept: "ARCH" },
    { code: "26151", name: "Architectural Design-IV", theoryPeriods: 2, practicalPeriods: 6, credit: 4, ownerDept: "ARCH" },
    { code: "26152", name: "History of Architecture-II", theoryPeriods: 2, practicalPeriods: 0, credit: 2, ownerDept: "ARCH" },
    { code: "26153", name: "Model Making", theoryPeriods: 0, practicalPeriods: 6, credit: 2, ownerDept: "ARCH" },
    { code: "26154", name: "Presentation and Visual Technique", theoryPeriods: 0, practicalPeriods: 6, credit: 2, ownerDept: "ARCH" },
    { code: "26161", name: "Architectural Design-V", theoryPeriods: 1, practicalPeriods: 6, credit: 3, ownerDept: "ARCH" },
    { code: "26162", name: "Computer Rendering and Animation-I", theoryPeriods: 0, practicalPeriods: 6, credit: 2, ownerDept: "ARCH" },
    { code: "26163", name: "Landscape Design", theoryPeriods: 2, practicalPeriods: 0, credit: 2, ownerDept: "ARCH" },
    { code: "26164", name: "Modern Architecture", theoryPeriods: 2, practicalPeriods: 0, credit: 2, ownerDept: "ARCH" },
    { code: "26165", name: "Interior Design-I", theoryPeriods: 1, practicalPeriods: 3, credit: 2, ownerDept: "ARCH" },
    { code: "26171", name: "Architectural Project", theoryPeriods: 0, practicalPeriods: 9, credit: 3, ownerDept: "ARCH" },
    { code: "26172", name: "Computer Rendering and Animation-II", theoryPeriods: 0, practicalPeriods: 6, credit: 2, ownerDept: "ARCH" },
    { code: "26173", name: "Urban Planning", theoryPeriods: 2, practicalPeriods: 3, credit: 3, ownerDept: "ARCH" },
    { code: "26174", name: "Professional Practice", theoryPeriods: 2, practicalPeriods: 3, credit: 3, ownerDept: "ARCH" },
    { code: "26175", name: "Interior Design-II", theoryPeriods: 1, practicalPeriods: 6, credit: 3, ownerDept: "ARCH" },
    { code: "26181", name: "Industrial Attachment & Project Presentation (Architecture)", theoryPeriods: 0, practicalPeriods: 36, credit: 12, ownerDept: "ARCH" },
];

// Semester-wise BTEB Probidhan-2022 curriculum mapping per department
const CURRICULUM: Record<string, Record<number, string[]>> = {
    CST: {
        1: ["21011", "25711", "25712", "25911", "25912", "28511", "26711"],
        2: ["25721", "25722", "25812", "25913", "25921", "28521", "28522", "26811"],
        3: ["25811", "25922", "25931", "28531", "28532", "28533", "26831"],
        4: ["25831", "28541", "28542", "28543", "28544", "26841", "29041"],
        5: ["25841", "28551", "28552", "28553", "28554", "28555", "28556"],
        6: ["25851", "25852", "28561", "28562", "28563", "28564", "28565", "28566"],
        7: ["25853", "28571", "28572", "28573", "28574", "28575", "28576"],
        8: ["28581"],
    },
    CVT: {
        1: ["21011", "25711", "25712", "25811", "25911", "25913", "26411", "26711"],
        2: ["25721", "25722", "25812", "25912", "25921", "26421", "26811", "27011"],
        3: ["25831", "25922", "25931", "26431", "26432", "26433", "28511"],
        4: ["25841", "26441", "26442", "26443", "26444", "26445", "26446", "26521"],
        5: ["25852", "26451", "26452", "26453", "26454", "26455", "26456"],
        6: ["26461", "26462", "26463", "26464", "28861", "28863", "29041"],
        7: ["25851", "25853", "26471", "26472", "26473", "26474", "26475", "28871"],
        8: ["26481"],
    },
    ET: {
        1: ["21011", "25711", "25712", "25812", "25911", "25912", "26711", "26712"],
        2: ["25721", "25722", "25921", "25922", "26721", "26722", "26811"],
        3: ["25913", "25931", "26731", "26732", "26833", "28511"],
        4: ["25811", "25841", "26741", "26742", "26743", "26845"],
        5: ["25851", "25852", "26751", "26752", "26753", "26754", "26853"],
        6: ["28567", "26761", "26762", "26763", "26842", "29041"],
        7: ["25831", "25853", "26771", "26772", "26773", "26774", "26875"],
        8: ["26781"],
    },
    MT: {
        1: ["21011", "25711", "25712", "25812", "25911", "25912", "27011", "27012"],
        2: ["25721", "25722", "25913", "25921", "25922", "26711", "27021"],
        3: ["25811", "25831", "25931", "27031", "27032", "27231", "28511"],
        4: ["25841", "26811", "27041", "27042", "27043", "27131", "29041"],
        5: ["25852", "27051", "27052", "27053", "27054", "27055", "28567"],
        6: ["25851", "26211", "27061", "27062", "27063", "27064", "27065"],
        7: ["25853", "27071", "27072", "27073", "27074", "27075", "29231"],
        8: ["27081"],
    },
    PT: {
        1: ["21011", "25711", "25712", "25811", "25812", "25911", "25912", "27111"],
        2: ["25721", "25722", "25913", "25921", "26711", "27011", "27121", "28511"],
        3: ["25922", "25931", "26811", "27012", "27131", "27231"],
        4: ["25841", "28567", "27041", "27043", "27141", "27142", "27143"],
        5: ["25831", "25852", "26241", "27051", "27053", "27151", "27152"],
        6: ["27061", "27062", "27065", "27161", "29041"],
        7: ["25851", "25853", "27071", "27073", "27171", "27172", "27173"],
        8: ["27181"],
    },
    ARCH: {
        1: ["21011", "25711", "25712", "25812", "25911", "25913", "26111", "26711"],
        2: ["25721", "25722", "25912", "25921", "26121", "26411", "28511"],
        3: ["25922", "25931", "26131", "26132", "26133", "26134", "26135"],
        4: ["25811", "25841", "26141", "26142", "26143", "26144", "26434", "26447"],
        5: ["25831", "26151", "26152", "26153", "26154", "26431", "26457"],
        6: ["25852", "26161", "26162", "26163", "26164", "26165", "26464", "29041"],
        7: ["25851", "25853", "26171", "26172", "26173", "26174", "26175", "27821"],
        8: ["26181"],
    },
};

export const seedSubjectsAndAssignments = async () => {
    const departments = await prisma.department.findMany();
    const semesters = await prisma.semester.findMany();

    const deptMap = new Map(departments.map((d) => [d.code, d.id]));
    const semMap = new Map(semesters.map((s) => [s.number, s.id]));
    const subjectMap = new Map<string, string>();

    for (const sub of SUBJECTS) {
        const ownerDeptId = deptMap.get(sub.ownerDept) ?? null;
        const totalMarks = Math.round(sub.credit * 50);
        const theoryMarks = Math.min(sub.theoryPeriods * 50, totalMarks);
        const practicalMarks = totalMarks - theoryMarks;

        const record = await prisma.subject.upsert({
            where: { code: sub.code },
            update: {
                name: sub.name,
                credit: sub.credit,
                theoryMarks,
                practicalMarks,
                totalMarks,
                departmentId: ownerDeptId,
                isActive: true,
            },
            create: {
                code: sub.code,
                name: sub.name,
                credit: sub.credit,
                theoryMarks,
                practicalMarks,
                totalMarks,
                departmentId: ownerDeptId,
                isActive: true,
            },
        });

        subjectMap.set(sub.code, record.id);
    }

    let assignmentCount = 0;

    for (const [deptCode, semesterMap] of Object.entries(CURRICULUM)) {
        const departmentId = deptMap.get(deptCode);
        if (!departmentId) {
            throw new Error(`Department not found: ${deptCode}`);
        }

        for (const [semNumStr, codes] of Object.entries(semesterMap)) {
            const semNum = Number(semNumStr);
            const semesterId = semMap.get(semNum);
            if (!semesterId) {
                throw new Error(`Semester not found: ${semNum}`);
            }

            for (const code of codes) {
                const subjectId = subjectMap.get(code);
                if (!subjectId) {
                    throw new Error(`Subject code ${code} missing from SUBJECTS catalog`);
                }

                await prisma.subjectAssignment.upsert({
                    where: {
                        subjectId_departmentId_semesterId: {
                            subjectId,
                            departmentId,
                            semesterId,
                        },
                    },
                    update: { isActive: true },
                    create: {
                        subjectId,
                        departmentId,
                        semesterId,
                        isActive: true,
                    },
                });
                assignmentCount++;
            }
        }
    }

    console.log(
        `Subjects seeded successfully (${SUBJECTS.length} BTEB Probidhan-2022 subjects, ${assignmentCount} department-semester assignments)`
    );
};
