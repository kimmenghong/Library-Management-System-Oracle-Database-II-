
-- =====================================================
-- C# REPORT ASSIGNMENT
-- ORACLE DATABASE
-- CREATE TABLES AND INSERT DATA
-- =====================================================


-- =====================================================
-- STEP 1: DROP OLD TABLES (IF THEY EXIST)
-- =====================================================

BEGIN
    EXECUTE IMMEDIATE 'DROP TABLE Product CASCADE CONSTRAINTS';
EXCEPTION
    WHEN OTHERS THEN
        IF SQLCODE != -942 THEN RAISE; END IF;
END;
/

BEGIN
    EXECUTE IMMEDIATE 'DROP TABLE Customer CASCADE CONSTRAINTS';
EXCEPTION
    WHEN OTHERS THEN
        IF SQLCODE != -942 THEN RAISE; END IF;
END;
/

BEGIN
    EXECUTE IMMEDIATE 'DROP TABLE Shipper CASCADE CONSTRAINTS';
EXCEPTION
    WHEN OTHERS THEN
        IF SQLCODE != -942 THEN RAISE; END IF;
END;
/

BEGIN
    EXECUTE IMMEDIATE 'DROP TABLE Supplier CASCADE CONSTRAINTS';
EXCEPTION
    WHEN OTHERS THEN
        IF SQLCODE != -942 THEN RAISE; END IF;
END;
/

BEGIN
    EXECUTE IMMEDIATE 'DROP TABLE Category CASCADE CONSTRAINTS';
EXCEPTION
    WHEN OTHERS THEN
        IF SQLCODE != -942 THEN RAISE; END IF;
END;
/


-- =====================================================
-- STEP 2: CREATE CATEGORY TABLE
-- =====================================================

CREATE TABLE Category (
    CategoryID NUMBER(10) PRIMARY KEY,
    CategoryName VARCHAR2(100) NOT NULL,
    Description VARCHAR2(255)
);


-- =====================================================
-- STEP 3: CREATE SUPPLIER TABLE
-- =====================================================

CREATE TABLE Supplier (
    SupplierID NUMBER(10) PRIMARY KEY,
    SupplierName VARCHAR2(100) NOT NULL,
    ContactName VARCHAR2(100),
    Phone VARCHAR2(20)
);


-- =====================================================
-- STEP 4: CREATE SHIPPER TABLE
-- =====================================================

CREATE TABLE Shipper (
    ShipperID NUMBER(10) PRIMARY KEY,
    ShipperName VARCHAR2(100) NOT NULL,
    Phone VARCHAR2(20)
);


-- =====================================================
-- STEP 5: CREATE CUSTOMER TABLE
-- =====================================================

CREATE TABLE Customer (
    CustomerID NUMBER(10) PRIMARY KEY,
    CustomerName VARCHAR2(100) NOT NULL,
    ContactName VARCHAR2(100),
    Phone VARCHAR2(20),
    Address VARCHAR2(255)
);


-- =====================================================
-- STEP 6: CREATE PRODUCT TABLE
-- =====================================================

CREATE TABLE Product (
    ProductID NUMBER(10) PRIMARY KEY,
    ProductName VARCHAR2(100) NOT NULL,
    CategoryID NUMBER(10),
    SupplierID NUMBER(10),
    Price NUMBER(10,2),

    CONSTRAINT FK_Product_Category
        FOREIGN KEY (CategoryID)
        REFERENCES Category(CategoryID),

    CONSTRAINT FK_Product_Supplier
        FOREIGN KEY (SupplierID)
        REFERENCES Supplier(SupplierID)
);


-- =====================================================
-- STEP 7: INSERT CATEGORY DATA
-- =====================================================

INSERT INTO Category
(CategoryID, CategoryName, Description)
VALUES
(1, 'Beverages', 'Soft drinks, coffees, teas, and beers');

INSERT INTO Category
(CategoryID, CategoryName, Description)
VALUES
(2, 'Condiments', 'Sweet and savory sauces, relishes, and seasonings');

INSERT INTO Category
(CategoryID, CategoryName, Description)
VALUES
(3, 'Confections', 'Desserts, candies, and sweet breads');


-- =====================================================
-- STEP 8: INSERT SUPPLIER DATA
-- =====================================================

INSERT INTO Supplier
(SupplierID, SupplierName, ContactName, Phone)
VALUES
(1, 'Exotic Liquids', 'Charlotte Cooper', '(171) 555-2222');

INSERT INTO Supplier
(SupplierID, SupplierName, ContactName, Phone)
VALUES
(2, 'New Orleans Delights', 'Shelley Burke', '(100) 555-4822');

INSERT INTO Supplier
(SupplierID, SupplierName, ContactName, Phone)
VALUES
(3, 'Grandma Kellys Homestead', 'Regina Murphy', '(313) 555-5735');


-- =====================================================
-- STEP 9: INSERT SHIPPER DATA
-- =====================================================

INSERT INTO Shipper
(ShipperID, ShipperName, Phone)
VALUES
(1, 'Speedy Express', '(503) 555-9831');

INSERT INTO Shipper
(ShipperID, ShipperName, Phone)
VALUES
(2, 'United Package', '(503) 555-3199');

INSERT INTO Shipper
(ShipperID, ShipperName, Phone)
VALUES
(3, 'Federal Shipping', '(503) 555-9931');


-- =====================================================
-- STEP 10: INSERT CUSTOMER DATA
-- =====================================================

INSERT INTO Customer
(CustomerID, CustomerName, ContactName, Phone, Address)
VALUES
(1, 'Alfreds Futterkiste', 'Maria Anders',
 '030-0074321', 'Obere Str. 57, Berlin');

INSERT INTO Customer
(CustomerID, CustomerName, ContactName, Phone, Address)
VALUES
(2, 'Ana Trujillo Emparedados', 'Ana Trujillo',
 '(5) 555-4729', 'Avda. de la Constitución 2222, México D.F.');

INSERT INTO Customer
(CustomerID, CustomerName, ContactName, Phone, Address)
VALUES
(3, 'Antonio Moreno Taquería', 'Antonio Moreno',
 '(5) 555-3932', 'Mataderos 2312, México D.F.');


-- =====================================================
-- STEP 11: INSERT PRODUCT DATA
-- =====================================================

INSERT INTO Product
(ProductID, ProductName, CategoryID, SupplierID, Price)
VALUES
(1, 'Chai', 1, 1, 18.00);

INSERT INTO Product
(ProductID, ProductName, CategoryID, SupplierID, Price)
VALUES
(2, 'Chang', 1, 1, 19.00);

INSERT INTO Product
(ProductID, ProductName, CategoryID, SupplierID, Price)
VALUES
(3, 'Aniseed Syrup', 2, 1, 10.00);

INSERT INTO Product
(ProductID, ProductName, CategoryID, SupplierID, Price)
VALUES
(4, 'Chef Antons Cajun Seasoning', 2, 2, 22.00);

INSERT INTO Product
(ProductID, ProductName, CategoryID, SupplierID, Price)
VALUES
(5, 'Genen Shouyu', 2, 3, 15.50);


-- =====================================================
-- STEP 12: SAVE ALL DATA
-- =====================================================

COMMIT;


-- =====================================================
-- STEP 13: CHECK ALL TABLES
-- =====================================================

SELECT * FROM Category;

SELECT * FROM Supplier;

SELECT * FROM Shipper;

SELECT * FROM Customer;

SELECT * FROM Product;


-- =====================================================
-- STEP 14: PRODUCT REPORT QUERY
-- =====================================================

SELECT
    P.ProductID,
    P.ProductName,
    P.CategoryID,
    P.SupplierID,
    P.Price
FROM Product P
ORDER BY P.ProductID;


-- =====================================================
-- END OF SCRIPT
-- =====================================================
